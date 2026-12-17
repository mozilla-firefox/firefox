/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

//! Compiling shaders ahead of time on the render thread.
//!
//! Many drivers do part of the shader compilation at the first draw call that
//! uses a program, because the final code depends on draw-time state such as
//! the vertex layout, the render target format and the blend state. So warming
//! up a shader means linking it and drawing one instance with it into a small
//! offscreen target, ahead of the first frame that needs it.

use api::{ImageBufferKind, ImageFormat};
use euclid::default::Transform3D;

use crate::device::{Device, DrawTarget, LoadOp, RenderPassDescriptor, StoreOp, Texture, TextureFilter};
use crate::internal_types::{RenderTargetInfo, Swizzle};
use crate::renderer::init::ONE_TIME_USAGE_HINT;
use crate::renderer::shade::{Shaders, ShaderWarmupJob, WarmupTarget};
use crate::renderer::vertex::RendererVAOs;
use crate::renderer::TextureSampler;

const TARGET_SIZE: i32 = 8;

/// Offscreen targets and placeholder textures for warmup draws.
pub struct ShaderWarmupResources {
    color_target: Texture,
    alpha_target: Texture,
    rgba8_texture: Texture,
    r8_texture: Texture,
    rgbaf32_texture: Texture,
    rgbai32_texture: Texture,
}

impl ShaderWarmupResources {
    pub fn new(device: &mut Device) -> Self {
        let mut create_target = |format| {
            device.create_texture(
                ImageBufferKind::Texture2D,
                format,
                TARGET_SIZE,
                TARGET_SIZE,
                TextureFilter::Nearest,
                Some(RenderTargetInfo { has_depth: false }),
            )
        };
        let color_target = create_target(ImageFormat::RGBA8);
        let alpha_target = create_target(ImageFormat::R8);

        let mut create_texture = |format: ImageFormat| {
            let texture = device.create_texture(
                ImageBufferKind::Texture2D,
                format,
                1,
                1,
                TextureFilter::Nearest,
                None,
            );
            let zeros = vec![0u8; format.bytes_per_pixel() as usize];
            device.upload_texture_immediate(&texture, &zeros);
            texture
        };

        ShaderWarmupResources {
            color_target,
            alpha_target,
            rgba8_texture: create_texture(ImageFormat::RGBA8),
            r8_texture: create_texture(ImageFormat::R8),
            rgbaf32_texture: create_texture(ImageFormat::RGBAF32),
            rgbai32_texture: create_texture(ImageFormat::RGBAI32),
        }
    }

    /// Binds a texture with the format each sampler expects, so that no
    /// sampler reads an unbound or mismatched texture.
    fn bind_textures(&self, device: &mut Device) {
        let bindings = [
            (TextureSampler::Color0, &self.rgba8_texture),
            (TextureSampler::Color1, &self.rgba8_texture),
            (TextureSampler::Color2, &self.rgba8_texture),
            (TextureSampler::Dither, &self.r8_texture),
            (TextureSampler::TransformPalette, &self.rgbaf32_texture),
            (TextureSampler::RenderTasks, &self.rgbaf32_texture),
            (TextureSampler::PrimitiveHeadersF, &self.rgbaf32_texture),
            (TextureSampler::PrimitiveHeadersI, &self.rgbai32_texture),
            (TextureSampler::ClipMask, &self.r8_texture),
            (TextureSampler::GpuBufferF, &self.rgbaf32_texture),
            (TextureSampler::GpuBufferI, &self.rgbai32_texture),
            (TextureSampler::PathEdges, &self.rgba8_texture),
        ];
        for (sampler, texture) in bindings {
            device.bind_texture(sampler, texture, Swizzle::default());
        }
    }

    pub fn deinit(self, device: &mut Device) {
        device.delete_texture(self.color_target);
        device.delete_texture(self.alpha_target);
        device.delete_texture(self.rgba8_texture);
        device.delete_texture(self.r8_texture);
        device.delete_texture(self.rgbaf32_texture);
        device.delete_texture(self.rgbai32_texture);
    }
}

/// How the renderer feeds instances to its draw calls. Warmup draws must
/// match it, since some drivers compile the vertex fetch code for the
/// attribute layout and divisor in use.
#[derive(Copy, Clone, Debug)]
pub struct InstancingMode {
    pub enable_instancing: bool,
    pub use_shared_instance_buffer: bool,
}

/// Links the job's shader and draws one zeroed instance with it. Must be
/// called between `Device::begin_warmup` and `Device::end_warmup`.
pub fn run_job(
    job: &ShaderWarmupJob,
    device: &mut Device,
    shaders: &mut Shaders,
    vaos: &mut RendererVAOs,
    resources: &ShaderWarmupResources,
    instancing: InstancingMode,
) -> Result<(), crate::device::ShaderError> {
    let shader = shaders.get_by_handle(job.shader);
    profile_marker!("warm up shader", shader.name());

    let target = match job.target {
        WarmupTarget::Color => &resources.color_target,
        WarmupTarget::Alpha => &resources.alpha_target,
    };

    device.set_default_render_state();
    device.set_blend_mode(job.blend_mode);

    let projection = Transform3D::ortho(
        0.0,
        TARGET_SIZE as f32,
        0.0,
        TARGET_SIZE as f32,
        device.ortho_near_plane(),
        device.ortho_far_plane(),
    );

    device.begin_render_pass(&RenderPassDescriptor {
        target: DrawTarget::from_texture(target, false),
        render_area: None,
        color_load: LoadOp::DontCare,
        depth_load: LoadOp::DontCare,
    });

    if let Err(err) = shader.bind_for_warmup(device, &projection) {
        device.end_render_pass(StoreOp::Store);
        return Err(err);
    }

    resources.bind_textures(device);

    let vertex_array_kind = shader.vertex_array_kind();
    let vao = &vaos[vertex_array_kind];
    device.bind_vertex_array(vao);
    let instance_stride = vao.instance_stride();

    if instancing.use_shared_instance_buffer {
        let instance = vec![0u8; instance_stride];
        let offset = vaos
            .shared_instance_buffer
            .as_mut()
            .expect("shared instance buffer mode enabled but no shared buffer")
            .push_instance_bytes(device, &instance, instance_stride);
        let base_instance = (offset / instance_stride) as u32;
        device.draw_indexed_triangles_instanced_base_instance_u16(6, 1, base_instance);
    } else if instancing.enable_instancing {
        let instance = vec![0u8; instance_stride];
        device.write_buffer(vaos.instance_buffer_mut(vertex_array_kind), &instance, ONE_TIME_USAGE_HINT);
        device.draw_indexed_triangles_instanced_u16(6, 1);
    } else {
        // Without instancing, the instance data is repeated for each of the
        // quad's 4 vertices. Repeating zeros is still zeros.
        let instance = vec![0u8; instance_stride * 4];
        device.write_buffer(vaos.instance_buffer_mut(vertex_array_kind), &instance, ONE_TIME_USAGE_HINT);
        device.draw_indexed_triangles(6);
    }

    device.end_render_pass(StoreOp::Store);
    device.invalidate_render_target(target);
    device.flush();

    Ok(())
}
