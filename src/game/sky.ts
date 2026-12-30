import * as THREE from 'three';
import { MapThemePalette, TRACK_MAPS } from './types';

export interface SunsetSkyHandle {
  mesh: THREE.Mesh;
  sunDirection: THREE.Vector3;
  applyTheme: (theme: MapThemePalette) => void;
  update: (time: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
}

/**
 * Custom GLSL atmospheric sky dome supporting dynamic per-map palettes:
 * Alpine Sunset, Copper Redrock Canyon Dusk, Glacier Twilight, and Volcanic Caldera Ember.
 */
export function createSunsetSky(initialTheme: MapThemePalette = TRACK_MAPS[0].theme): SunsetSkyHandle {
  const sunDirection = new THREE.Vector3(-0.18, 0.135, -0.974).normalize();

  const geometry = new THREE.SphereGeometry(1250, 36, 24);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDirection.clone() },
      uTime: { value: 0 },
      uZenith: { value: new THREE.Vector3(...initialTheme.zenith) },
      uUpper: { value: new THREE.Vector3(...initialTheme.upper) },
      uMid: { value: new THREE.Vector3(...initialTheme.mid) },
      uHoriz: { value: new THREE.Vector3(...initialTheme.horiz) },
      uGround: { value: new THREE.Vector3(...initialTheme.ground) },
      uSunColor: { value: new THREE.Vector3(...initialTheme.sunColor) },
      uSunGlow: { value: new THREE.Vector3(...initialTheme.sunGlow) },
      uCloudShadow: { value: new THREE.Vector3(...initialTheme.cloudShadow) },
      uCloudLit: { value: new THREE.Vector3(...initialTheme.cloudLit) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform vec3 uZenith;
      uniform vec3 uUpper;
      uniform vec3 uMid;
      uniform vec3 uHoriz;
      uniform vec3 uGround;
      uniform vec3 uSunColor;
      uniform vec3 uSunGlow;
      uniform vec3 uCloudShadow;
      uniform vec3 uCloudLit;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.08;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.25, 1.0);
        float hUp = max(dir.y, 0.0);

        vec3 sky = mix(uHoriz, uMid, smoothstep(0.0, 0.18, hUp));
        sky = mix(sky, uUpper, smoothstep(0.15, 0.44, hUp));
        sky = mix(sky, uZenith, smoothstep(0.40, 0.92, hUp));

        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float wideGlow = pow(sunCos, 3.2) * 0.62;
        float midGlow  = pow(sunCos, 16.0) * 0.72;
        float halo     = pow(sunCos, 96.0) * 1.15;
        float sunDisk  = smoothstep(0.9982, 0.9994, sunCos);

        vec3 coreColor = vec3(1.0, 0.96, 0.86);
        sky += uSunGlow * wideGlow * (1.0 - smoothstep(0.35, 0.9, hUp));
        sky += uSunColor * midGlow;
        sky += coreColor * halo;
        sky = mix(sky, coreColor * 1.55, sunDisk);

        if (dir.y > 0.015) {
          vec2 cloudUv = dir.xz / (dir.y + 0.16) * 1.35 + vec2(uTime * 0.006, uTime * 0.002);
          float c1 = fbm(cloudUv * vec2(1.0, 2.2));
          float c2 = fbm(cloudUv * vec2(2.3, 4.1) - vec2(uTime * 0.004, 0.0));
          float cloudDensity = smoothstep(0.48, 0.78, c1 * 0.72 + c2 * 0.34);
          cloudDensity *= smoothstep(0.015, 0.14, dir.y) * (1.0 - smoothstep(0.65, 0.96, dir.y));

          vec3 cloudLit = mix(uCloudLit, vec3(1.0, 0.86, 0.62), pow(sunCos, 5.0) * 0.75);
          vec3 cloudCol = mix(uCloudShadow, cloudLit, 0.32 + 0.68 * pow(sunCos, 1.4));
          sky = mix(sky, cloudCol, cloudDensity * 0.72);
        }

        if (dir.y < 0.0) {
          sky = mix(uHoriz * 0.82, uGround, smoothstep(0.0, -0.22, h));
        }

        float hazeBand = exp(-abs(dir.y) * 14.0) * 0.26;
        sky += mix(uMid, uSunColor, pow(sunCos, 2.0)) * hazeBand;

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

  return {
    mesh,
    sunDirection,
    applyTheme(theme: MapThemePalette) {
      material.uniforms.uZenith.value.set(...theme.zenith);
      material.uniforms.uUpper.value.set(...theme.upper);
      material.uniforms.uMid.value.set(...theme.mid);
      material.uniforms.uHoriz.value.set(...theme.horiz);
      material.uniforms.uGround.value.set(...theme.ground);
      material.uniforms.uSunColor.value.set(...theme.sunColor);
      material.uniforms.uSunGlow.value.set(...theme.sunGlow);
      material.uniforms.uCloudShadow.value.set(...theme.cloudShadow);
      material.uniforms.uCloudLit.value.set(...theme.cloudLit);
    },
    update(time: number, cameraPos: THREE.Vector3) {
      material.uniforms.uTime.value = time;
      mesh.position.copy(cameraPos);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
