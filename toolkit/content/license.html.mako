## This Source Code Form is subject to the terms of the Mozilla Public
## License, v. 2.0. If a copy of the MPL was not distributed with this file,
## You can obtain one at http://mozilla.org/MPL/2.0/.
##
## Rendered by toolkit/content/gen_license_html.py from the LICENSES
## declarations collected across the tree into <objdir>/licenses.json.
## Do not add license text here; add it to the moz.build that owns the code.
<!DOCTYPE HTML>
<!-- This Source Code Form is subject to the terms of the Mozilla Public
   - License, v. 2.0. If a copy of the MPL was not distributed with this file,
   - You can obtain one at http://mozilla.org/MPL/2.0/.  -->

<html lang="en">
  <head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src chrome:; img-src chrome:; object-src 'none'">
    <meta charset="utf-8">
    <meta name="color-scheme" content="light dark">
    <meta name="viewport" content="width=device-width">
    <title>Licenses</title>
## Android packages neither info-pages.css nor the design tokens it imports;
## its aboutLicense.css stands alone.
% if config.get("MOZ_BUILD_APP") != "mobile/android":
    <link rel="stylesheet" href="chrome://global/skin/in-content/info-pages.css">
% endif
    <link rel="stylesheet" href="chrome://global/skin/aboutLicense.css">
  </head>

  <body id="lic-info">
  <div class="license-header">
    <div>
      <h1><a id="top"></a>Licenses</h1>
% if app_license_block:
${app_license_block}\
% endif
    </div>
  </div>
  <div>
    <p>All of the <b>source code</b> to this product is
       available under licenses which are both
       <a href="https://www.gnu.org/philosophy/free-sw.html">free</a> and
       <a href="https://www.opensource.org/docs/definition.php">open source</a>.
       A URL identifying the specific source code used to create this copy can be found
       on the <a href="about:buildconfig">build configuration page</a>, and you can read
       <a href="https://source.firefox.dev/docs/contributing/contribution_quickref.html">instructions
       on how to download and build the code for yourself</a>.
    </p>

    <p>More specifically, most of the source code is available under the
       <a href="#mpl">Mozilla Public License 2.0</a> (MPL).
       The MPL has a
       <a href="https://www.mozilla.org/MPL/2.0/FAQ/">FAQ</a> to help
       you understand it. The remainder of the software which is not
       under the MPL is available under one of a variety of other
       free and open source licenses. Those that require reproduction
       of the license text in the distribution are given below.
       (Note: your copy of this product may not contain code covered by one
       or more of the licenses listed here, depending on the exact product
       and version you choose.)
    </p>

    <ul class="license-index">
% for license in licenses:
      <li><a href="#${license['id']}">${license['title']}</a></li>
% endfor
    </ul>

    <ul>
% if acknowledgements:
      <li><a href="#acknowledgements">Acknowledgements</a>
% endif
% if credit_groups:
      <li><a href="#open-source-software">Open Source Software</a>
% endif
      <li><a href="#trademarks">Trademarks</a>
% if config.get("OS_ARCH") == "WINNT":
      <li><a href="#proprietary-notices">Proprietary Operating System Components</a>
% endif
    </ul>

% if app_license_list_block:
The following licenses are specific to code used by the
${app_license_product_name}
product.

<!-- Index of product-specific licenses for non-Firefox apps. -->
${app_license_list_block}\
% endif


    </div>

    <hr>

    <table class="licenses">
      <thead>
        <tr>
          <th>Name</th>
          <th>Paths</th>
          <th>License</th>
        </tr>
      </thead>
      <tbody>
% for license in licenses:
        <tr>
          <td>
            <h2><a id="${license['id']}"></a>${license['title']}</h2>
          </td>
          <td>
            <div class="license-meta">
% if license['notice']:
            ${license['notice']}
% endif
% if license['paths'] and not license['notice_names_paths']:
% if not license['notice_leads_paths']:
            <p>This license applies to the following paths:</p>
% endif
            <ul class="license-paths">
% for path in license['paths']:
              <li><code>${path}</code></li>
% endfor
            </ul>
% endif
% if not license['notice'] and not license['paths']:
            <p>N/A</p>
% endif
            </div>
          </td>
          <td class="license-text">
% if license['html']:
${license['text']}\
% else:
            <pre>
${license['text']}\
</pre>
% endif
          </td>
        </tr>
% endfor
      </tbody>
    </table>

% if acknowledgements:
    <hr>

    <h2><a id="acknowledgements"></a>Acknowledgements</h2>

    <p>Some licenses require, and others request, an acknowledgement of
    their use in this product. We are very grateful to the following
    people and projects for their contributions:</p>

    <ul>
% for acknowledgement in acknowledgements:
      <li>${acknowledgement}</li>
% endfor
    </ul>
% endif

% if credit_groups:
    <hr>

    <h2><a id="open-source-software"></a>Open Source Software</h2>

    <p>This product is built on the work of many open source projects.
    It includes the following software, and we are grateful to everyone
    who writes and maintains it.</p>

    <ul>
% for group in credit_groups:
      <li><a href="#${group['id']}">${group['title']}</a> (${len(group['components'])})</li>
% endfor
    </ul>

% for group in credit_groups:
    <h3><a id="${group['id']}"></a>${group['title']}</h3>

    <table class="credits">
      <thead>
        <tr>
          <th>Name</th>
          <th>Version</th>
          <th>License</th>
        </tr>
      </thead>
      <tbody>
% for c in group['components']:
        <tr>
% if c['url']:
          <td><a href="${c['url']}">${c['name']}</a></td>
% else:
          <td>${c['name']}</td>
% endif
          <td>${c['version']}</td>
          <td>\
% if c['license']:
<code>${c['license']}</code>\
% endif
</td>
        </tr>
% endfor
      </tbody>
    </table>
% endfor
% endif

    <hr>

    <h2><a id="trademarks"></a>Trademarks</h2>

    <ul>
      <li>Google Play and the Google Play logo are trademarks of Google LLC.</li>
      <li>App Store® and the App Store® logo are trademarks of Apple, Inc.</li>
    </ul>



% if config.get("OS_ARCH") == "WINNT":

    <hr>

    <h2><a id="proprietary-notices"></a>Proprietary Operating System Components</h2>

    <p>Under some circumstances, under our
    <a href="https://www.mozilla.org/foundation/licensing/binary-components/">binary components policy</a>,
    Mozilla may decide to include additional
    operating system vendor code with the installer of our products designed
    for that vendor's proprietary platform, to make our products work well on
    that specific operating system. The following license statements
    apply to such inclusions.</p>

    <h3><a id="directx"></a>Microsoft Windows: Terms for 'Microsoft Distributable Code'</h3>

    <p>These terms apply to the following files;
    they are referred to below as "Distributable Code":
      <ul>
        <li><var>msvc*.dll</var> (C and C++ runtime libraries)</li>
        <li><var>vcruntime*.dll</var> (Visual C++ Runtime)</li>
      </ul>
    </p>

<pre>
Copyright (c) Microsoft Corporation.

The Distributable Code may be used and distributed only if you comply with the
following terms:

(i)   You may use, copy, and distribute the Distributable Code only as part of
      this product;
(ii)  You may not use the Distributable Code on a platform other than Windows;
(iii) You may not alter any copyright, trademark or patent notice in the
      Distributable Code;
(iv)  You may not modify or distribute the source code of any Distributable
      Code so that any part of the source code becomes subject to the MPL or
      any other copyleft license;
(v)   You must comply with any technical limitations in the Distributable Code
      that only allow you to use it in certain ways; and
(vi)  You must comply with all domestic and international export laws and
      regulations that apply to the Distributable Code.
</pre>

% endif

% if app_license_body_block:
<!-- List of product-specific licenses for non-Firefox apps. -->
${app_license_body_block}\
% endif

      <hr>

      <p><a href="#top">Return to top</a>.</p>
    </div>
  </body>
</html>
