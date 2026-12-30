import * as THREE from 'three';

export interface SunsetSkyHandle {
  mesh: THREE.Mesh;
  sunDirection: THREE.Vector3;
  update: (time: number, cameraPos: THREE.Vector3) => void;
  dispose: () => void;
}

/**
 * Custom GLSL sunset mountain sky dome with blazing golden sun disk,
 * Mie atmospheric scattering, deep twilight zenith, rose/coral mid-sky,
 * and drifting layered sunset cloud bands.
 */
export function createSunsetSky(): SunsetSkyHandle {
  // Low blazing sunset directly ahead in the mountain pass notch (-Z)
  const sunDirection = new THREE.Vector3(-0.18, 0.135, -0.974).normalize();

  const geometry = new THREE.SphereGeometry(1250, 36, 24);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDirection.clone() },
      uTime: { value: 0 },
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
      varying vec3 vWorldDir;

      // Fast smooth hash noise for drifting sunset cloud bands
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

        // Rich alpine sunset vertical palette
        vec3 colZenith = vec3(0.11, 0.14, 0.30);     // deep alpine twilight indigo
        vec3 colUpper  = vec3(0.32, 0.21, 0.36);     // muted violet-plum
        vec3 colMid    = vec3(0.76, 0.34, 0.31);     // alpenglow rose-coral
        vec3 colHoriz  = vec3(0.98, 0.58, 0.28);     // blazing amber gold
        vec3 colGround = vec3(0.24, 0.16, 0.18);     // warm dusk valley mist below horizon

        vec3 sky = mix(colHoriz, colMid, smoothstep(0.0, 0.18, hUp));
        sky = mix(sky, colUpper, smoothstep(0.15, 0.44, hUp));
        sky = mix(sky, colZenith, smoothstep(0.40, 0.92, hUp));

        // Warm Mie forward scattering glow around the sun
        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float wideGlow = pow(sunCos, 3.2) * 0.62;
        float midGlow  = pow(sunCos, 16.0) * 0.72;
        float halo     = pow(sunCos, 96.0) * 1.15;
        float sunDisk  = smoothstep(0.9982, 0.9994, sunCos);

        vec3 sunColor = vec3(1.0, 0.76, 0.42);
        vec3 coreColor = vec3(1.0, 0.96, 0.84);
        sky += vec3(0.98, 0.48, 0.20) * wideGlow * (1.0 - smoothstep(0.35, 0.9, hUp));
        sky += sunColor * midGlow;
        sky += coreColor * halo;
        sky = mix(sky, coreColor * 1.55, sunDisk);

        // Drifting sunset altocumulus cloud ribbons
        if (dir.y > 0.015) {
          vec2 cloudUv = dir.xz / (dir.y + 0.16) * 1.35 + vec2(uTime * 0.006, uTime * 0.002);
          float c1 = fbm(cloudUv * vec2(1.0, 2.2));
          float c2 = fbm(cloudUv * vec2(2.3, 4.1) - vec2(uTime * 0.004, 0.0));
          float cloudDensity = smoothstep(0.48, 0.78, c1 * 0.72 + c2 * 0.34);
          // Fade clouds neatly near horizon and high zenith
          cloudDensity *= smoothstep(0.015, 0.14, dir.y) * (1.0 - smoothstep(0.65, 0.96, dir.y));

          // Clouds lit warm gold-orange on underside toward sun, dusty plum on shadow side
          vec3 cloudShadow = vec3(0.29, 0.19, 0.28);
          vec3 cloudLit = mix(vec3(0.99, 0.56, 0.30), vec3(1.0, 0.84, 0.54), pow(sunCos, 5.0));
          vec3 cloudCol = mix(cloudShadow, cloudLit, 0.32 + 0.68 * pow(sunCos, 1.4));
          sky = mix(sky, cloudCol, cloudDensity * 0.72);
        }

        // Below horizon blends smoothly into sunset valley fog color
        if (dir.y < 0.0) {
          sky = mix(colHoriz * 0.82, colGround, smoothstep(0.0, -0.22, h));
        }

        // Subtle horizon atmospheric haze band for seamless mountain blend
        float hazeBand = exp(-abs(dir.y) * 14.0) * 0.26;
        sky += mix(vec3(0.82, 0.42, 0.34), vec3(1.0, 0.68, 0.35), pow(sunCos, 2.0)) * hazeBand;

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
