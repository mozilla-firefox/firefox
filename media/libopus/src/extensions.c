/* Copyright (c) 2022 Amazon */
/*
   Redistribution and use in source and binary forms, with or without
   modification, are permitted provided that the following conditions
   are met:

   - Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.

   - Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.

   THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
   ``AS IS'' AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
   LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
   A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER
   OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
   EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
   PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
   PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
   LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
   NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
   SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/

#ifdef HAVE_CONFIG_H
#include "config.h"
#endif


#include "opus_types.h"
#include "opus_defines.h"
#include "arch.h"
#include "os_support.h"
#include "opus_private.h"
#include "stack_alloc.h"


/* Given an extension payload (i.e., excluding the initial ID byte), advance
    data to the next extension and return the length of the remaining
    extensions.
   N.B., a "Repeat These Extensions" extension (ID==2) does not advance past
    the repeated extension payloads.
   That requires higher-level logic. */
static opus_int32 skip_extension_payload(const unsigned char **pdata,
 opus_int32 len, opus_int32 *pheader_size, int id_byte,
 opus_int32 trailing_short_len)
{
   const unsigned char *data;
   opus_int32 header_size;
   int id, L;
   data = *pdata;
   header_size = 0;
   id = id_byte>>1;
   L = id_byte&1;
   if ((id == 0 && L == 1) || id == 2)
   {
      /* Nothing to do. */
   } else if (id > 0 && id < 32)
   {
      if (len < L)
         return -1;
      data += L;
      len -= L;
   } else {
      if (L==0)
      {
         if (len < trailing_short_len) return -1;
         data += len - trailing_short_len;
         len = trailing_short_len;
      } else {
         opus_int32 bytes=0;
         opus_int32 lacing;
         do {
            if (len < 1)
               return -1;
            lacing = *data++;
            bytes += lacing;
            header_size++;
            len -= lacing + 1;
         } while (lacing == 255);
         if (len < 0)
            return -1;
         data += bytes;
      }
   }
   *pdata = data;
   *pheader_size = header_size;
   return len;
}

/* Given an extension, advance data to the next extension and return the
   length of the remaining extensions.
   N.B., a "Repeat These Extensions" extension (ID==2) only advances past the
    extension ID byte.
   Higher-level logic is required to skip the extension payloads that come
    after it.*/
static opus_int32 skip_extension(const unsigned char **pdata, opus_int32 len,
 opus_int32 *pheader_size)
{
   const unsigned char *data;
   int id_byte;
   if (len == 0) {
      *pheader_size = 0;
      return 0;
   }
   if (len < 1)
      return -1;
   data = *pdata;
   id_byte = *data++;
   len--;
   len = skip_extension_payload(&data, len, pheader_size, id_byte, 0);
   if (len >= 0) {
      *pdata = data;
      (*pheader_size)++;
   }
   return len;
}

void opus_extension_iterator_init(OpusExtensionIterator *iter,
 const unsigned char *data, opus_int32 len, opus_int32 nb_frames) {
   celt_assert(len >= 0);
   celt_assert(data != NULL || len == 0);
   celt_assert(nb_frames >= 0 && nb_frames <= 48);
   iter->repeat_data = iter->curr_data = iter->data = data;
   iter->last_long = iter->src_data = NULL;
   iter->curr_len = iter->len = len;
   iter->repeat_len = iter->src_len = 0;
   iter->trailing_short_len = 0;
   iter->curr_short_zeros_seen = 0;
   iter->repeat_short_zeros_seen = 0;
   iter->future_short_zeros_seen = 0;
   iter->frame_max = iter->nb_frames = nb_frames;
   iter->repeat_frame = iter->curr_frame = 0;
   iter->repeat_l = 0;
}

/* Reset the iterator so it can start iterating again from the first
    extension. */
void opus_extension_iterator_reset(OpusExtensionIterator *iter) {
   iter->repeat_data = iter->curr_data = iter->data;
   iter->last_long = NULL;
   iter->curr_len = iter->len;
   iter->repeat_frame = iter->curr_frame = 0;
   iter->trailing_short_len = 0;
   iter->curr_short_zeros_seen = 0;
   iter->repeat_short_zeros_seen = 0;
   iter->future_short_zeros_seen = 0;
}

/* Tell the iterator not to return any extensions for frames of index
    frame_max or larger.
   This can allow it to stop iterating early if these extensions are not
    needed. */
void opus_extension_iterator_set_frame_max(OpusExtensionIterator *iter,
 int frame_max) {
   iter->frame_max = IMIN(frame_max, iter->nb_frames);
}

/* Return the next repeated extension.
   The return value is non-zero if one is found, negative on error, or 0 if we
    have finished repeating extensions. */
static int opus_extension_iterator_next_repeat(OpusExtensionIterator *iter,
 opus_extension_data *ext) {
   opus_int32 header_size;
   celt_assert(iter->repeat_frame > 0);
   for (;iter->repeat_frame < iter->nb_frames; iter->repeat_frame++) {
      while (iter->src_len > 0) {
         const unsigned char *curr_data0;
         int repeat_id_byte;
         repeat_id_byte = *iter->src_data;
         iter->src_len = skip_extension(&iter->src_data, iter->src_len,
          &header_size);
         /* We skipped this extension earlier, so it should not fail now. */
         celt_assert(iter->src_len >= 0);
         /* Don't repeat padding or frame separators with a 0 increment. */
         if (repeat_id_byte <= 3) continue;
         /* Ignore multiple instances of the same short zero-byte extension
             per frame. */
         if (repeat_id_byte < 63 && !(repeat_id_byte&1)) {
            opus_uint32 flag;
            int id;
            id = repeat_id_byte>>1;
            flag = (opus_uint32)1<<id;
            if (iter->repeat_short_zeros_seen & flag) continue;
            iter->repeat_short_zeros_seen |= flag;
         }
         /* If the "Repeat These Extensions" extension had L == 0 and this
             is the last repeated long extension, then force decoding the
             payload with L = 0. */
         if (iter->repeat_l == 0
          && iter->repeat_frame + 1 >= iter->nb_frames
          && iter->src_data == iter->last_long) {
            repeat_id_byte &= ~1;
         }
         curr_data0 = iter->curr_data;
         iter->curr_len = skip_extension_payload(&iter->curr_data,
          iter->curr_len, &header_size, repeat_id_byte,
          iter->trailing_short_len);
         if (iter->curr_len < 0) {
            return OPUS_INVALID_PACKET;
         }
         celt_assert(iter->curr_data - iter->data
          == iter->len - iter->curr_len);
         /* If we were asked to stop at frame_max, skip extensions for later
             frames. */
         if (iter->repeat_frame >= iter->frame_max) {
            continue;
         }
         if (ext != NULL) {
            ext->id = repeat_id_byte >> 1;
            ext->frame = iter->repeat_frame;
            ext->len = iter->curr_data - curr_data0 - header_size;
            ext->data = curr_data0 + header_size;
         }
         return 1;
      }
      /* We finished repeating the extensions for this frame. */
      iter->src_data = iter->repeat_data;
      iter->src_len = iter->repeat_len;
      iter->repeat_short_zeros_seen = iter->future_short_zeros_seen;
   }
   /* We finished repeating extensions. */
   iter->repeat_data = iter->curr_data;
   iter->last_long = NULL;
   /* If L == 0, advance the frame number to handle the case where we did
       not consume all of the data with an L == 0 long extension. */
   if (iter->repeat_l == 0) {
      iter->curr_frame++;
      /* Ignore additional padding if we have reached frame_max. */
      if (iter->curr_frame >= iter->frame_max) {
         iter->curr_len = 0;
      }
   }
   iter->repeat_frame = 0;
   iter->future_short_zeros_seen = iter->curr_short_zeros_seen;
   return 0;
}

/* Return the next extension (excluding real padding, separators, and repeat
    indicators, but including the repeated extensions) in bitstream order.
   Due to the extension repetition mechanism, extensions are not necessarily
    returned in frame order. */
int opus_extension_iterator_next(OpusExtensionIterator *iter,
 opus_extension_data *ext) {
   opus_int32 header_size;
   if (iter->curr_len < 0) {
      return OPUS_INVALID_PACKET;
   }
   if (iter->repeat_frame > 0) {
      int ret;
      /* We are in the process of repeating some extensions. */
      ret = opus_extension_iterator_next_repeat(iter, ext);
      if (ret) return ret;
   }
   /* Checking this here allows opus_extension_iterator_set_frame_max() to be
       called at any point. */
   if (iter->curr_frame >= iter->frame_max) {
      return 0;
   }
   while (iter->curr_len > 0) {
      const unsigned char *curr_data0;
      int id;
      int L;
      curr_data0 = iter->curr_data;
      id = *curr_data0>>1;
      L = *curr_data0&1;
      iter->curr_len = skip_extension(&iter->curr_data, iter->curr_len,
       &header_size);
      if (iter->curr_len < 0) {
         return OPUS_INVALID_PACKET;
      }
      celt_assert(iter->curr_data - iter->data == iter->len - iter->curr_len);
      if (id == 1) {
         if (L == 0) {
            iter->curr_frame++;
         }
         else {
            /* A frame increment of 0 is a no-op. */
            if (!curr_data0[1]) continue;
            iter->curr_frame += curr_data0[1];
         }
         if (iter->curr_frame >= iter->nb_frames) {
            iter->curr_len = -1;
            return OPUS_INVALID_PACKET;
         }
         /* If we were asked to stop at frame_max, skip extensions for later
             frames. */
         if (iter->curr_frame >= iter->frame_max) {
            iter->curr_len = 0;
         }
         iter->repeat_data = iter->curr_data;
         iter->last_long = NULL;
         iter->curr_short_zeros_seen = iter->future_short_zeros_seen;
      }
      else if (id == 2) {
         int ret;
         iter->repeat_l = L;
         iter->repeat_frame = iter->curr_frame + 1;
         iter->repeat_len = curr_data0 - iter->repeat_data;
         iter->src_data = iter->repeat_data;
         iter->src_len = iter->repeat_len;
         iter->repeat_short_zeros_seen = iter->future_short_zeros_seen;
         ret = opus_extension_iterator_next_repeat(iter, ext);
         if (ret) return ret;
      }
      else if (id > 2) {
         /* Update the location of the last long extension.
            This lets us know when we need to modify the last L flag if we
             repeat these extensions with L=0. */
         if (id >= 32) {
           iter->last_long = iter->curr_data;
           iter->trailing_short_len = 0;
         }
         /* Ignore multiple instances of the same short zero-byte extension
             per frame. */
         else if (L == 0) {
            opus_uint32 flag;
            flag = (opus_uint32)1<<id;
            if (iter->curr_short_zeros_seen & flag) continue;
            iter->curr_short_zeros_seen |= flag;
         }
         /* Otherwise, keep track of how many payload bytes follow the last
             long extension. */
         else iter->trailing_short_len += L;
         if (ext != NULL) {
            ext->id = id;
            ext->frame = iter->curr_frame;
            ext->len = iter->curr_data - curr_data0 - header_size;
            ext->data = curr_data0 + header_size;
         }
         return 1;
      }
   }
   return 0;
}

int opus_extension_iterator_find(OpusExtensionIterator *iter,
 opus_extension_data *ext, int id) {
   opus_extension_data curr_ext;
   int ret;
   for(;;) {
      ret = opus_extension_iterator_next(iter, &curr_ext);
      if (ret <= 0) {
         return ret;
      }
      if (curr_ext.id == id) {
         *ext = curr_ext;
         return ret;
      }
   }
}

/* Count the number of extensions, excluding real padding, separators, and
    repeat indicators, but including the repeated extensions. */
opus_int32 opus_packet_extensions_count(const unsigned char *data,
 opus_int32 len, int nb_frames)
{
   OpusExtensionIterator iter;
   opus_int32 count;
   opus_extension_iterator_init(&iter, data, len, nb_frames);
   for (count=0; opus_extension_iterator_next(&iter, NULL) > 0; count++);
   return count;
}

/* Count the number of extensions for each frame, excluding real padding and
    separators and repeat indicators, but including the repeated extensions. */
opus_int32 opus_packet_extensions_count_ext(const unsigned char *data,
 opus_int32 len, opus_int32 *nb_frame_exts, int nb_frames) {
   OpusExtensionIterator iter;
   opus_extension_data ext;
   opus_int32 count;
   opus_extension_iterator_init(&iter, data, len, nb_frames);
   OPUS_CLEAR(nb_frame_exts, nb_frames);
   for (count=0; opus_extension_iterator_next(&iter, &ext) > 0; count++) {
      nb_frame_exts[ext.frame]++;
   }
   return count;
}

/* Extract extensions from Opus padding (excluding real padding, separators,
    and repeat indicators, but including the repeated extensions) in bitstream
    order.
   Due to the extension repetition mechanism, extensions are not necessarily
    returned in frame order. */
opus_int32 opus_packet_extensions_parse(const unsigned char *data,
 opus_int32 len, opus_extension_data *extensions, opus_int32 *nb_extensions,
 int nb_frames) {
   OpusExtensionIterator iter;
   opus_int32 count;
   int ret;
   celt_assert(nb_extensions != NULL);
   celt_assert(extensions != NULL || *nb_extensions == 0);
   opus_extension_iterator_init(&iter, data, len, nb_frames);
   for (count=0;; count++) {
      opus_extension_data ext;
      ret = opus_extension_iterator_next(&iter, &ext);
      if (ret <= 0) break;
      if (count == *nb_extensions) {
         return OPUS_BUFFER_TOO_SMALL;
      }
      extensions[count] = ext;
   }
   *nb_extensions = count;
   return ret;
}

/* Extract extensions from Opus padding (excluding real padding, separators,
    and repeat indicators, but including the repeated extensions) in frame
    order.
   nb_frame_exts must be filled with the output of
    opus_packet_extensions_count_ext(). */
opus_int32 opus_packet_extensions_parse_ext(const unsigned char *data,
 opus_int32 len, opus_extension_data *extensions, opus_int32 *nb_extensions,
 const opus_int32 *nb_frame_exts, int nb_frames) {
   OpusExtensionIterator iter;
   opus_extension_data ext;
   opus_int32 nb_frames_cum[49];
   opus_int32 count;
   opus_int32 prev_total;
   int ret;
   celt_assert(nb_extensions != NULL);
   celt_assert(extensions != NULL || *nb_extensions == 0);
   celt_assert(nb_frames <= 48);
   /* Convert the frame extension count array to a cumulative sum. */
   prev_total = 0;
   for (count=0; count<nb_frames; count++) {
      opus_int32 total;
      total = nb_frame_exts[count] + prev_total;
      nb_frames_cum[count] = prev_total;
      prev_total = total;
   }
   nb_frames_cum[count] = prev_total;
   opus_extension_iterator_init(&iter, data, len, nb_frames);
   for (count=0;; count++) {
      opus_int32 idx;
      ret = opus_extension_iterator_next(&iter, &ext);
      if (ret <= 0) break;
      idx = nb_frames_cum[ext.frame]++;
      if (idx >= *nb_extensions) {
         return OPUS_BUFFER_TOO_SMALL;
      }
      celt_assert(idx < nb_frames_cum[ext.frame + 1]);
      extensions[idx] = ext;
   }
   *nb_extensions = count;
   return ret;
}

static opus_int32 write_extension_payload(unsigned char *data, opus_int32 len,
 opus_int32 pos, const opus_extension_data *ext, int last) {
   celt_assert(ext->id >= 3 && ext->id <= 127);
   if (ext->id < 32)
   {
      if (ext->len < 0 || ext->len > 1)
         return OPUS_BAD_ARG;
      if (ext->len > 0) {
         if (len-pos < ext->len)
            return OPUS_BUFFER_TOO_SMALL;
         if (data) data[pos] = ext->data[0];
         pos++;
      }
   } else {
      opus_int32 length_bytes;
      if (ext->len < 0)
         return OPUS_BAD_ARG;
      length_bytes = 1 + ext->len/255;
      if (last)
         length_bytes = 0;
      if (len-pos < length_bytes || len-pos-length_bytes < ext->len)
         return OPUS_BUFFER_TOO_SMALL;
      if (!last)
      {
         opus_int32 j;
         for (j=0;j<ext->len/255;j++) {
            if (data) data[pos] = 255;
            pos++;
         }
         if (data) data[pos] = ext->len % 255;
         pos++;
      }
      if (data && ext->len > 0) OPUS_COPY(&data[pos], ext->data, ext->len);
      pos += ext->len;
   }
   return pos;
}

static opus_int32 write_extension(unsigned char *data, opus_int32 len,
 opus_int32 pos, const opus_extension_data *ext, int last) {
   if (len-pos < 1)
      return OPUS_BUFFER_TOO_SMALL;
   celt_assert(ext->id >= 3 && ext->id <= 127);
   if (data) data[pos] = (ext->id<<1) + (ext->id < 32 ? ext->len : !last);
   pos++;
   return write_extension_payload(data, len, pos, ext, last);
}

opus_int32 opus_packet_extensions_generate(unsigned char *data, opus_int32 len,
 const opus_extension_data *extensions, opus_int32 nb_extensions,
 int nb_frames, int pad)
{
   return opus_packet_extensions_generate_from_iterators(data, len,
    extensions, nb_extensions, NULL, 0, nb_frames, pad);
}

/* A cursor used to bundle the iterator state for a single frame. */
typedef struct OpusExtensionCursor {
  OpusExtensionIterator iter;
  opus_extension_data   ext;
  opus_extension_data   first_iter_ext;
  opus_int32            curr_idx;
  opus_int32            arr_max_idx;
  opus_int32            iter_max_idx;
} OpusExtensionCursor;

/* Advance the cursor to the next extension from frame f.
   extensions is the array of initial extensions, and frame_offs is the offset
    to apply to translate iterator frame numbers to output frame numbers. */
static void opus_ext_cursor_advance(OpusExtensionCursor *cur,
 const opus_extension_data *extensions, int f, int frame_offs) {
   if (cur->curr_idx < cur->arr_max_idx) {
      cur->curr_idx++;
      if (cur->curr_idx < cur->arr_max_idx) {
         while (extensions[cur->curr_idx].frame != f) cur->curr_idx++;
         *&cur->ext = *(extensions + cur->curr_idx);
      }
      else if (cur->curr_idx < cur->iter_max_idx) {
         *&cur->ext = *&cur->first_iter_ext;
      }
   }
   else {
      cur->curr_idx++;
      if (cur->curr_idx < cur->iter_max_idx) {
         int target_frame;
         target_frame = f - frame_offs;
         do {
            int ret;
            ret = opus_extension_iterator_next(&cur->iter, &cur->ext);
            celt_assert(ret > 0);
         }
         while (cur->ext.frame != target_frame);
         cur->ext.frame = f;
      }
   }
}

/* Generates a new encoded extension representation from a list of iterators.
   Each iterator can specify a sub-range of its frames to include and an
    offset to add to the input frame numbers to get the corresponding frame
    number for the output.
   The corresponding output frame ranges must be in order and must not
    overlap.
   The iterators will be destructively modified by this function. */
opus_int32 opus_packet_extensions_generate_from_iterators(unsigned char *data,
 opus_int32 len, const opus_extension_data *initial_extensions,
 opus_int32 nb_initial_extensions, opus_ext_iterator_range *iters,
 int nb_iters, int nb_frames, int pad)
{
   VARDECL(OpusExtensionCursor, output_cur);
   VARDECL(OpusExtensionCursor, repeat_cur);
   VARDECL(int, frame_offs);
   opus_int32 pos = 0;
   opus_int32 written = 0;
   opus_int32 nb_extensions;
   opus_int32 idx;
   int curr_frame = 0;
   int ret;
   int f;
   int i;
   ALLOC_STACK;
   if (len < 0 || nb_frames < 1 || nb_frames > 48 || nb_initial_extensions < 0
    || (nb_initial_extensions > 0 && initial_extensions == NULL)
    || nb_iters < 0 || (nb_iters > 0 && iters == NULL))
   {
      RESTORE_STACK;
      return OPUS_BAD_ARG;
   }
   ALLOC(output_cur, nb_frames, OpusExtensionCursor);
   ALLOC(repeat_cur, nb_frames, OpusExtensionCursor);
   ALLOC(frame_offs, nb_frames, int);
   OPUS_CLEAR(frame_offs, nb_frames);
   {
      int prev_frame_max;
      prev_frame_max = 0;
      for (i=0; i<nb_iters; i++)
      {
         if (iters[i].frame_min + iters[i].frame_offs < prev_frame_max
          || iters[i].frame_min >= iters[i].iter.frame_max
          || iters[i].iter.frame_max + iters[i].frame_offs > nb_frames)
         {
            RESTORE_STACK;
            return OPUS_BAD_ARG;
         }
         prev_frame_max = iters[i].iter.frame_max + iters[i].frame_offs;
         for (f=iters[i].frame_min; f<iters[i].iter.frame_max; f++)
         {
            frame_offs[f + iters[i].frame_offs] = iters[i].frame_offs;
         }
      }
   }
   /* Do a little work up-front to make this O(nb_extensions) instead of
       O(nb_extensions*nb_frames) so long as the extensions from each source
       are in frame order (without requiring that they be in frame order). */
   OPUS_CLEAR(output_cur, nb_frames);
   for (idx=0;idx<nb_initial_extensions;idx++)
   {
      f = initial_extensions[idx].frame;
      if (f < 0 || f >= nb_frames)
      {
         RESTORE_STACK;
         return OPUS_BAD_ARG;
      }
      if (initial_extensions[idx].id < 3 || initial_extensions[idx].id > 127)
      {
         RESTORE_STACK;
         return OPUS_BAD_ARG;
      }
      if (output_cur[f].arr_max_idx == 0)
      {
         /* We found the first array extension for this frame.
            Remember it. */
         output_cur[f].curr_idx = idx;
         *&output_cur[f].ext = *(initial_extensions + idx);
      }
      output_cur[f].arr_max_idx = idx+1;
   }
   for (f=0; f<nb_frames; f++) {
      output_cur[f].iter_max_idx = output_cur[f].arr_max_idx;
   }
   nb_extensions = nb_initial_extensions;
   for (i=0; i<nb_iters; i++)
   {
      OpusExtensionIterator *iter;
      iter = &iters[i].iter;
      for (;;)
      {
         opus_extension_data ext;
         ret = opus_extension_iterator_next(iter, &ext);
         if (ret <= 0) break;
         if (ext.frame < iters[i].frame_min) continue;
         f = ext.frame + iters[i].frame_offs;
         if (output_cur[f].iter_max_idx == output_cur[f].arr_max_idx)
         {
            /* We found the first iterator extension for this frame.
               Remember it. */
            *&output_cur[f].iter = *iter;
            /* A small optimization to avoid the iterator filling in extension
                descriptors for frames after the current one. */
            opus_extension_iterator_set_frame_max(&output_cur[f].iter,
             ext.frame + 1);
            ext.frame = f;
            if (output_cur[f].curr_idx < output_cur[f].arr_max_idx)
            {
               *&output_cur[f].first_iter_ext = *&ext;
            }
            else *&output_cur[f].ext = *&ext;
         }
         if (nb_extensions >= OPUS_INT32_MAX) {
            RESTORE_STACK;
            return OPUS_BAD_ARG;
         }
         nb_extensions++;
         output_cur[f].iter_max_idx++;
      }
      if (ret < 0) {
         RESTORE_STACK;
         return ret;
      }
   }
   OPUS_COPY(repeat_cur, output_cur, nb_frames);
   for (f=0; f<nb_frames; f++)
   {
      opus_int32 last_long_idx;
      opus_int32 repeat_count;
      repeat_count = 0;
      last_long_idx = -1;
      if (f + 1 < nb_frames)
      {
         while (repeat_cur[f].curr_idx < repeat_cur[f].iter_max_idx)
         {
            int g;
            /* Test if we can repeat this extension in future frames. */
            for (g=f+1; g<nb_frames; g++)
            {
               if (repeat_cur[g].curr_idx >= repeat_cur[g].iter_max_idx) break;
               if (repeat_cur[f].ext.id != repeat_cur[g].ext.id) break;
               if (repeat_cur[g].ext.id < 32
                && repeat_cur[g].ext.len != repeat_cur[f].ext.len)
               {
                  break;
               }
            }
            if (g < nb_frames) break;
            /* We can! */
            /* If this is a long extension, save the index of the last
                instance, so we can modify its L flag. */
            if (repeat_cur[f].ext.id >= 32)
            {
               last_long_idx = repeat_cur[nb_frames-1].curr_idx;
            }
            /* Using the repeat mechanism almost always makes the
                encoding smaller (or at least no larger).
               However, there's one case where that might not be true: if
                the last repeated long extension in the last frame was
                previously the last extension, but using the repeat
                mechanism makes that no longer true (because there are other
                non-repeated extensions in earlier frames that must now be
                coded after it), and coding its length requires more bytes
                than the repeat mechanism saves.
               This can only be true if its length is at least 255 bytes
                (although sometimes it requires even more).
               Currently we do not check for that, and just always use the
                repeat mechanism if we can.
               See git history for code that does the check. */
            /* Advance the repeat cursors. */
            for (g=f; g<nb_frames; g++)
            {
               opus_ext_cursor_advance(repeat_cur + g,
                initial_extensions, g, frame_offs[g]);
            }
            repeat_count++;
         }
      }
      while (output_cur[f].curr_idx < output_cur[f].iter_max_idx)
      {
         /* Insert separator when needed. */
         if (f != curr_frame)
         {
            int diff = f - curr_frame;
            if (len-pos < 2)
            {
               RESTORE_STACK;
               return OPUS_BUFFER_TOO_SMALL;
            }
            if (diff == 1)
            {
               if (data) data[pos] = 0x02;
               pos++;
            } else
            {
               if (data) data[pos] = 0x03;
               pos++;
               if (data) data[pos] = diff;
               pos++;
            }
            curr_frame = f;
         }
         pos = write_extension(data, len, pos, &output_cur[f].ext,
          written + 1 == nb_extensions);
         if (pos < 0) {
            RESTORE_STACK;
            return pos;
         }
         written++;
         /* Advance the output cursor. */
         opus_ext_cursor_advance(output_cur + f,
          initial_extensions, f, frame_offs[f]);
         if (output_cur[f].curr_idx == repeat_cur[f].curr_idx)
         {
            opus_int32 nb_repeated;
            int last;
            int g;
            /* Add the repeat indicator. */
            nb_repeated = repeat_count*(nb_frames - (f + 1));
            last = written + nb_repeated == nb_extensions
             || (last_long_idx < 0
             && output_cur[f].curr_idx >= output_cur[f].iter_max_idx);
            if (len-pos < 1)
            {
               RESTORE_STACK;
               return OPUS_BUFFER_TOO_SMALL;
            }
            if (data) data[pos] = 0x04 + !last;
            pos++;
            for (g=f+1;g<nb_frames;g++)
            {
               do
               {
                  pos = write_extension_payload(data, len, pos,
                   &output_cur[g].ext, last && g == nb_frames-1
                   && output_cur[g].curr_idx == last_long_idx);
                  if (pos < 0)
                  {
                     RESTORE_STACK;
                     return pos;
                  }
                  opus_ext_cursor_advance(output_cur + g,
                   initial_extensions, g, frame_offs[g]);
                  written++;
               }
               while (output_cur[g].curr_idx < repeat_cur[g].curr_idx);
            }
            if (last) curr_frame++;
         }
      }
   }
   celt_assert(written == nb_extensions);
   /* If we need to pad, just prepend 0x01 bytes. Even better would be to fill the
      end with zeros, but that requires checking that turning the last extension into
      an L=1 case still fits. */
   if (pad && pos < len)
   {
      opus_int32 padding = len - pos;
      if (data) {
         OPUS_MOVE(data+padding, data, pos);
         for (idx=0;idx<padding;idx++)
            data[idx] = 0x01;
      }
      pos += padding;
   }
   RESTORE_STACK;
   return pos;
}

#if 0
#include <stdio.h>
int main()
{
   opus_extension_data ext[] = {{2, 0, (const unsigned char *)"a", 1},
   {32, 10, (const unsigned char *)"DRED", 4},
   {33, 1, (const unsigned char *)"NOT DRED", 8},
   {3, 4, (const unsigned char *)NULL, 0}
   };
   opus_extension_data ext2[10];
   int i, len;
   int nb_ext = 10;
   unsigned char packet[10000];
   len = opus_packet_extensions_generate(packet, 32, ext, 4, 1);
   for (i=0;i<len;i++)
   {
      printf("%#04x ", packet[i]);
      if (i%16 == 15)
         printf("\n");
   }
   printf("\n");
   printf("count = %d\n", opus_packet_extensions_count(packet, len));
   opus_packet_extensions_parse(packet, len, ext2, &nb_ext);
   for (i=0;i<nb_ext;i++)
   {
      int j;
      printf("%d %d {", ext2[i].id, ext2[i].frame);
      for (j=0;j<ext2[i].len;j++) printf("%#04x ", ext2[i].data[j]);
      printf("} %d\n", ext2[i].len);
   }
}
#endif
