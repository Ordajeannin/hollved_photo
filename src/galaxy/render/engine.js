/**
 * The render loop. Owns the WebGL renderer, the camera and three passes:
 *
 *   1. scene      -> HDR target   additive layers: catalogue, stars, clouds, CMB
 *   2. tone map   -> screen       generalized Reinhard, on luminance
 *   3. postScene  -> screen       labels, crisp and unaffected by the tone curve
 *
 * with the afterToneMap callbacks (the solar overlay, the label layout) between
 * 2 and 3.
 *
 * Rendering is on demand: a frame is drawn only when the camera moved or
 * markDirty() was called, and the loop stops when nothing is in motion.
 */
import * as THREE from 'three';
import { RETINA, MAX_PIXELS, PRINT_LIMITS, DEFAULT_PHOTO_LOOK, fitsDirect, isPrintSize, planExport, printFrame } from './photography.mjs';
import { encodePrintPNG } from './printPNG.mjs';

var CAMERA_FOV  = 70; // vertical field of view (degrees), human central vision is about 60
// Safe because NOTHING drawn with this camera uses depth: the HDR target has no
// depth buffer, the catalogue and CMB materials set depthTest and depthWrite
// false, and every label sets depthTest false. Only clipping changes.
var CAMERA_NEAR = 1e-17;
var CAMERA_FAR  = 1e5;

var EXPOSURE = 500.0;
var POWER    = 0.4;

export default function createEngine(container) {
  var pixelScale = { value: 1 };
  var photoPointScale = { value: 1 };
  var photoLook = DEFAULT_PHOTO_LOOK;
  var pointProjectionY = { value: 1 };
  var revision = 0;
  var exporting = false;
  var destroyed = false;
  var compositionViewport = null;
  var printFraming = false;
  var beforeRenderCallbacks = [];
  var afterToneMapCallbacks = [];
  var frameCallbacks  = [];
  var resizeCallbacks = [];
  var update = function() { return false; };   // see setUpdate

  var scene     = new THREE.Scene();
  var postScene = new THREE.Scene();   // labels, drawn after tone-mapping
  var camera    = new THREE.PerspectiveCamera(CAMERA_FOV,
    container.clientWidth / container.clientHeight, CAMERA_NEAR, CAMERA_FAR);
  scene.add(camera);

  var renderer = new THREE.WebGLRenderer({ antialias: false });
  var gl = renderer.getContext();
  var pointSizeRange = Array.from(gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE));
  var photoPointRaster = { value: new THREE.Vector2(pointSizeRange[0], 1) };
  renderer.autoClear = false;   // all clears are explicit so postScene can add on top
  renderer.setClearColor(0x000000, 1);
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.appendChild(renderer.domElement);

  var printGuide = document.createElement('div');
  printGuide.className = 'photo-print-guide';
  printGuide.setAttribute('aria-hidden', 'true');
  printGuide.hidden = true;
  container.appendChild(printGuide);

  var hdrTarget = createHdrTarget();
  var tmMesh    = createToneMappingMesh();
  var tmScene   = new THREE.Scene();
  var tmCamera  = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  tmScene.add(tmMesh);

  var lastCamPos  = new THREE.Vector3();
  var lastCamQuat = new THREE.Quaternion();
  var needsRender = true;
  var loopRunning = false;
  var rafId, lastFrameTime = 0;

  window.addEventListener('resize', onResize, false);
  markDirty();

  return {
    scene:        function() { return scene; },
    postScene:    function() { return postScene; },
    camera:       function() { return camera; },
    renderer:     function() { return renderer; },
    getContainer: function() { return container; },
    getExposure:  function() { return EXPOSURE; },
    getPower:     function() { return POWER; },
    markDirty:    markDirty,
    pixelScale:   pixelScale,
    photoPointScale: photoPointScale,
    photoPointRaster: photoPointRaster,
    setPhotoLook: function(look) {
      if (look.filamentBrightness === photoLook.filamentBrightness && look.pointSize === photoLook.pointSize) return;
      photoLook = look;
      markDirty();
    },
    pointProjectionY: pointProjectionY,
    getViewport: function() { return compositionViewport ? compositionViewport.slice() :
      [container.clientWidth, container.clientHeight]; },
    setCompositionViewport: function(viewport) {
      compositionViewport = viewport ? viewport.slice() : null;
      onResize();
    },
    setPrintFraming: function(enabled) {
      printFraming = enabled;
      printGuide.hidden = !enabled;
      if (enabled) {
        var size = renderer.getSize(new THREE.Vector2());
        updatePrintGuide(size.x, size.y);
      }
    },
    exportPNG:    exportPNG,
    exportLimits: exportLimits,
    destroy:      destroy,

    /**
     * The controls' per-frame step: fn(deltaSeconds) moves the camera and returns
     * whether anything is still in motion -- a held key, a gliding orbit -- which
     * keeps the loop running on a frame where the camera has not moved yet.
     */
    setUpdate: function(fn) { update = fn; },

    onFrame:  function(cb) { frameCallbacks.push(cb); },
    offFrame: function(cb) { remove(frameCallbacks, cb); },
    onResize:  function(cb) { resizeCallbacks.push(cb); },
    offResize: function(cb) { remove(resizeCallbacks, cb); },
    // After the camera has settled for the frame (controls, animations) and
    // before anything is drawn: the place to decide what is visible. Deciding
    // it after the frame is a frame late, and that late frame is the one left
    // on screen when the camera stops.
    onBeforeRender:  function(cb) { beforeRenderCallbacks.push(cb); },
    offBeforeRender: function(cb) { remove(beforeRenderCallbacks, cb); },
    onAfterToneMap:  function(cb) { afterToneMapCallbacks.push(cb); },
    offAfterToneMap: function(cb) { remove(afterToneMapCallbacks, cb); }
  };

  function markDirty() {
    ++revision;
    requestRedraw();
  }

  function requestRedraw() {
    needsRender = true;
    if (!loopRunning) {
      loopRunning = true;
      rafId = requestAnimationFrame(frame);
    }
  }

  function frame(time) {
    // Controls first: they may move the camera. A markDirty() from in there
    // cannot keep the loop alive -- this frame's own render consumes it -- which
    // is why update() reports motion instead.
    var delta = lastFrameTime ? Math.min((time - lastFrameTime) / 1000, 0.1) : 0;
    lastFrameTime = time;
    var busy = update(delta);
    var i;
    for (i = 0; i < frameCallbacks.length; ++i) frameCallbacks[i](time);

    var moved = !camera.position.equals(lastCamPos) || !camera.quaternion.equals(lastCamQuat);
    if (moved || needsRender) {
      lastCamPos.copy(camera.position);
      lastCamQuat.copy(camera.quaternion);
      drawFrame();
      needsRender = false;
    }

    if (moved || needsRender || busy || frameCallbacks.length > 0) {
      rafId = requestAnimationFrame(frame);
    } else {
      loopRunning = false;
      // So the first frame after idle measures no elapsed time rather than the
      // whole idle gap, which the 0.1 s clamp turned into a jump at the start of
      // every drag, glide and keypress.
      lastFrameTime = 0;
    }
  }

  function drawFrame(checkTarget, renderCamera = camera, tileProjection) {
    pointProjectionY.value = camera.projectionMatrix.elements[5];
    photoPointScale.value = pixelScale.value * (photoLook.pointSize / 100);
    photoPointRaster.value.y = Math.min(1, photoLook.pointSize / 50);
    tmMesh.material.uniforms.filamentGain.value = photoLook.filamentBrightness / 100;
    var i;
    for (i = 0; i < beforeRenderCallbacks.length; ++i) beforeRenderCallbacks[i](camera);
    renderer.setRenderTarget(hdrTarget);
    renderer.clear();
    if (checkTarget) {
      var gl = renderer.getContext();
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw new Error('Mémoire graphique insuffisante pour cet export.');
    }
    renderer.render(scene, renderCamera);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(tmScene, tmCamera);
    for (i = 0; i < afterToneMapCallbacks.length; ++i) afterToneMapCallbacks[i](renderer, renderCamera, tileProjection);
    renderer.render(postScene, renderCamera);
  }

  function exportLimits() {
    var gl = renderer.getContext();
    var viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    var side = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    return { maxWidth: Math.min(side, viewport[0]), maxHeight: Math.min(side, viewport[1]),
      maxPixels: MAX_PIXELS, pointSizeRange: pointSizeRange.slice(),
      hdr: hdrTarget.texture.type === THREE.HalfFloatType };
  }

  async function exportPNG(options = RETINA) {
    if (exporting) throw new Error('Un export est déjà en cours.');
    var size = renderer.getSize(new THREE.Vector2());
    var reference = compositionViewport || [size.x, size.y];
    var plan = planExport(options.width, options.height, reference[0], reference[1], PRINT_LIMITS, printFraming);
    if (renderer.getContext().isContextLost()) throw new Error('Contexte graphique perdu. Rechargez la scène.');
    var limits = exportLimits();
    exporting = true;
    try {
      // The print path applies the crop projection even if future devices can
      // render the entire preset in one pass.
      if (!(printFraming && isPrintSize(plan.width, plan.height)) && fitsDirect(plan.width, plan.height, limits))
        return await exportDirect(plan, size);
      return await exportTiled(plan, limits, options);
    } finally {
      exporting = false;
    }
  }

  async function exportDirect(plan, size) {
    var gl = renderer.getContext();
    if (gl.isContextLost()) throw new Error('Contexte graphique perdu. Rechargez la scène.');
    var oldScale = pixelScale.value;
    var output = document.createElement('canvas');
    output.width = plan.width; output.height = plan.height;
    var ctx = output.getContext('2d');
    if (!ctx) throw new Error('Impossible de créer le canevas PNG.');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, plan.width, plan.height);
    var target = renderer.getRenderTarget();
    try {
      // All passes use the live camera and the same logical viewport. Only point
      // raster sizes scale: their subpixel flux and visibility thresholds stay put.
      pixelScale.value = plan.scale;
      resizeForExport(gl, plan.renderWidth, plan.renderHeight);
      drawFrame(true);
      if (gl.isContextLost()) throw new Error('Mémoire graphique épuisée pendant le rendu.');
      // Copy immediately after drawing, before WebGL may discard its back buffer.
      // The DOM interface never enters this canvas. No preserveDrawingBuffer needed.
      ctx.drawImage(renderer.domElement, plan.x, plan.y);
    } finally {
      pixelScale.value = oldScale;
      renderer.setSize(size.x, size.y, false);
      hdrTarget.setSize(size.x, size.y);
      renderer.setRenderTarget(target);
      lastFrameTime = 0;
      markDirty();
    }
    try {
      return await new Promise(function(resolve, reject) {
        output.toBlob(function(blob) {
          if (blob) resolve(blob);
          else reject(new Error('Encodage PNG impossible. Essayez une résolution plus petite.'));
        }, 'image/png');
      });
    } finally {
      output.width = output.height = 0;
    }
  }

  function resizeForExport(gl, width, height) {
    renderer.setSize(width, height, false);
    hdrTarget.setSize(width, height);
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height)
      throw new Error('Cette résolution dépasse la capacité du navigateur.');
  }

  async function exportTiled(plan, limits, { onProgress, signal }) {
    const gl = renderer.getContext();
    // WebGL can clip a whole point when its centre lies outside the frustum.
    // Each tile includes every centre that can contribute to its interior.
    const pad = Math.ceil(limits.pointSizeRange[1] / 2) + 2;
    const tileWidth = Math.min(4096, limits.maxWidth) - 2 * pad;
    const bandHeight = Math.min(1024, limits.maxHeight - 2 * pad);
    if (tileWidth < 1 || bandHeight < 1) throw new Error('Ce GPU ne permet pas de découper cette image.');

    const view = camera.clone(false);
    const projection = new THREE.Matrix4();
    const initialRevision = revision;
    const rowBytes = 1 + plan.width * 3; // filter byte then RGB, initialized to black
    const size = renderer.getSize(new THREE.Vector2());
    const oldScale = pixelScale.value;
    const previousTarget = renderer.getRenderTarget();

    function checkScene() {
      signal?.throwIfAborted();
      if (destroyed || revision !== initialRevision || !camera.position.equals(view.position) ||
          !camera.quaternion.equals(view.quaternion)) {
        throw new Error('La scène a changé pendant l’export. Stabilisez la vue, puis réessayez.');
      }
      if (gl.isContextLost()) throw new Error('Contexte graphique perdu. Rechargez la scène.');
    }

    const printDensity = isPrintSize(plan.width, plan.height)
      ? Math.round(300 / 0.0254) : undefined;
    return encodePrintPNG(plan.width, plan.height, async write => {
      for (let top = 0; top < plan.height; top += bandHeight) {
        checkScene();
        const bottom = Math.min(top + bandHeight, plan.height);
        const rows = new Uint8Array((bottom - top) * rowBytes);
        const y = Math.max(0, top - plan.y);
        const endY = Math.min(plan.renderHeight, bottom - plan.y);
        if (endY > y) {
          try {
            pixelScale.value = plan.scale;
            camera.updateMatrixWorld(); // full-frame projection for label layout
            for (let x = 0; x < plan.renderWidth; x += tileWidth) {
              const width = Math.min(tileWidth, plan.renderWidth - x);
              const height = endY - y;
              const left = Math.max(0, x - pad);
              const upper = Math.max(0, y - pad);
              const right = Math.min(plan.renderWidth, x + width + pad);
              const lower = Math.min(plan.renderHeight, endY + pad);
              const paddedWidth = right - left;
              const paddedHeight = lower - upper;
              resizeForExport(gl, paddedWidth, paddedHeight);
              // Apply the centered print crop, then the tile crop in clip space.
              // Label layout still sees the full camera, as it does in the guide.
              projection.set(plan.cropX * plan.renderWidth / paddedWidth, 0, 0,
                (plan.renderWidth - 2 * left - paddedWidth) / paddedWidth,
                0, plan.cropY * plan.renderHeight / paddedHeight, 0,
                (2 * upper + paddedHeight - plan.renderHeight) / paddedHeight,
                0, 0, 1, 0, 0, 0, 0, 1);
              view.projectionMatrix.multiplyMatrices(projection, camera.projectionMatrix);
              view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
              drawFrame(true, view, projection);
              const pixels = new Uint8Array(width * height * 4);
              gl.readPixels(x - left, lower - endY, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
              if (gl.isContextLost()) throw new Error('Mémoire graphique épuisée pendant le rendu.');
              for (let row = 0; row < height; ++row) {
                let from = (height - 1 - row) * width * 4;
                let to = (y + plan.y + row - top) * rowBytes + 1 + (plan.x + x) * 3;
                for (let col = 0; col < width; ++col, from += 4, to += 3) {
                  rows[to] = pixels[from];
                  rows[to + 1] = pixels[from + 1];
                  rows[to + 2] = pixels[from + 2];
                }
              }
            }
          } finally {
            pixelScale.value = oldScale;
            renderer.setSize(size.x, size.y, false);
            hdrTarget.setSize(size.x, size.y);
            renderer.setRenderTarget(previousTarget);
            lastFrameTime = 0;
            requestRedraw();
          }
        }
        await write(rows);
        onProgress?.(bottom / plan.height);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
      signal?.throwIfAborted();
    }, printDensity);
  }

  function updatePrintGuide(w, h) {
    if (!printFraming || !w || !h) return;
    var [viewWidth, viewHeight] = compositionViewport || [w, h];
    var frame = printFrame(viewWidth, viewHeight);
    printGuide.style.width = (frame.width * w / viewWidth) + 'px';
    printGuide.style.height = (frame.height * h / viewHeight) + 'px';
  }

  function onResize() {
    var w = container.clientWidth, h = container.clientHeight;
    var logicalW = w, logicalH = h;
    if (compositionViewport) {
      logicalW = compositionViewport[0]; logicalH = compositionViewport[1];
      var scale = Math.min(w / logicalW, h / logicalH);
      w = Math.max(1, Math.round(logicalW * scale));
      h = Math.max(1, Math.round(logicalH * scale));
      pixelScale.value = scale;
    } else pixelScale.value = 1;
    camera.aspect = logicalW / logicalH;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.left = '50%'; renderer.domElement.style.top = '50%';
    renderer.domElement.style.transform = 'translate(-50%, -50%)';
    hdrTarget.setSize(w, h);
    updatePrintGuide(w, h);
    for (var i = 0; i < resizeCallbacks.length; ++i) resizeCallbacks[i](logicalH, logicalW);
    markDirty();
  }

  function destroy() {
    destroyed = true;
    window.removeEventListener('resize', onResize, false);
    cancelAnimationFrame(rafId);
    container.removeChild(renderer.domElement);
    printGuide.remove();
    hdrTarget.dispose();
    tmMesh.material.dispose();
    tmMesh.geometry.dispose();
  }

  function createHdrTarget() {
    // HalfFloat wherever the device can render to a float texture -- either
    // extension says so -- which is desktop, Android and iOS alike. 8-bit only on
    // very old hardware.
    var halfFloat = renderer.extensions.has('EXT_color_buffer_half_float') ||
                    renderer.extensions.has('EXT_color_buffer_float');
    return new THREE.WebGLRenderTarget(container.clientWidth, container.clientHeight, {
      type:          halfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      format:        THREE.RGBAFormat,
      minFilter:     THREE.NearestFilter,
      magFilter:     THREE.NearestFilter,
      // Nothing drawn into it tests or writes depth (see CAMERA_NEAR above), so
      // a depth buffer would only be cleared and carried every frame.
      depthBuffer:   false,
      stencilBuffer: false
    });
  }

  function createToneMappingMesh() {
    return new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: {
          tDiffuse: { value: hdrTarget.texture },
          exposure: { value: EXPOSURE },
          power:    { value: POWER },
          filamentGain: { value: 1 }
        },
        vertexShader: [
          'varying vec2 vUv;',
          'void main() {',
          '  vUv = uv;',
          '  gl_Position = vec4(position.xy, 0.0, 1.0);',
          '}'
        ].join('\n'),
        fragmentShader: [
            'uniform sampler2D tDiffuse;',
            'uniform float exposure;',
            'uniform float power;',
            'uniform float filamentGain;',
            'varying vec2 vUv;',
            'void main() {',
            '  vec3 c = texture2D(tDiffuse, vUv).rgb * exposure;',
            '  float L = dot(c, vec3(0.2126, 0.7152, 0.0722));',
        // Generalized Reinhard luminance tone mapping
            '  float Lm = L / pow(1.0 + pow(L, power), 1.0/power);',
        // Adjust low and mid tones, leaving black and the upper range anchored.
        // Scale all three channels together so the curve keeps the source hue.
            '  Lm *= mix(filamentGain, 1.0, smoothstep(0.0, 0.5, Lm));',

          //   '  float Lm = (L*(2.51*L+0.03)) / (L*(2.43*L+0.59)+0.14);',
          //   '  float bL = power * max(L, 0.0);',
          //   '  float Lm = log(bL + sqrt(bL * bL + 1.0)) / power;', // asinh(beta*L) / beta

            '  gl_FragColor = vec4(clamp(c * (Lm / max(L, 0.0001)), 0.0, 1.0), 1.0);',

        // Generalized Reinhard RGB tone mapping
            // '  gl_FragColor = vec4(c / pow(1.0 + pow(c, vec3(power)), vec3(1.0/power)), 1.0);',
          '}'
        ].join('\n'),
        depthTest:  false,
        depthWrite: false
      })
    );
  }
}

function remove(list, cb) {
  var i = list.indexOf(cb);
  if (i >= 0) list.splice(i, 1);
}
