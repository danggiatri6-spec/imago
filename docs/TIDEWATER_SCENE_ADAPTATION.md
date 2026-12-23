# Tidewater scene adaptation

Imago includes a native Three.js / React Three Fiber scene adaptation inspired by
[dgreenheck/tidewater](https://github.com/dgreenheck/tidewater).

## Scope

The Imago scene recreates the setting rather than embedding Tidewater's standalone game:
a tropical island, beach bay, timber pier, small fishing village, moored fishing boat,
shallow reef rocks and palms. Imago retains control of avatars, movement, camera,
permissions and multiplayer synchronization.

Tidewater's current application uses its own WebGPU/WGSL rendering engine. It is not a
drop-in React Three Fiber scene, so its game renderer, fishing gameplay, shop economy,
player controller and game UI are not bundled into Imago. The first Imago adaptation
uses native Three.js geometry and a shared analytical height query for avatar grounding.

## Licensing and assets

The Tidewater repository's source code is released under the MIT License:

Copyright (c) 2026 DRG Software Solutions LLC

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

The upstream project credits third-party assets separately (including Poly Haven scans,
Freesound recordings and Microsoft Rocketbox characters), each under its own license.
Those upstream assets are not copied by this initial Imago adaptation. Any later import
must preserve the relevant per-asset attribution and license; the upstream MIT license
does not relicense those third-party assets.

Upstream project: https://github.com/dgreenheck/tidewater
