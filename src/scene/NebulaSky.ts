import * as THREE from 'three';

// Render at the far depth so the opaque planets occlude the sky, while the
// existing canvas stars remain visible through the thinner parts of the gas.
export function createNebulaSky(texture: THREE.Texture, earth: THREE.Vector3) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      gas: { value: texture },
      clock: { value: 0 },
      aspect: { value: 1 },
      pan: { value: 0 },
      surge: { value: 0 },
      cursor: { value: new THREE.Vector2() },
      tint: { value: new THREE.Vector4() },
      earth: { value: earth },
    },
    vertexShader: `
      varying vec2 screen;
      varying vec3 sunrise;
      uniform vec3 earth;
      uniform vec2 cursor;
      uniform float clock;
      void main() {
        screen = uv;
        // Tangent to the unit Earth in camera space. Offset the disc slightly
        // across the limb so depth testing reveals it gradually.
        vec3 center = (viewMatrix * vec4(earth, 1.)).xyz;
        float distanceToEarth = length(center);
        vec3 axis = normalize(center);
        vec3 bearing = normalize(vec3(-.79, .61, 0.));
        vec3 outward = normalize(bearing - axis * dot(bearing, axis));
        float rise = .005 + .014 * sin(clock * .095) + cursor.x * .018;
        vec3 ray = axis * sqrt(max(.001, distanceToEarth * distanceToEarth - 1.)) + outward * (1. + rise);
        vec4 clip = projectionMatrix * vec4(ray, 1.);
        sunrise = vec3(.5 + .5 * clip.xy / max(.01,clip.w),
          (1. - smoothstep(3., 6., distanceToEarth)) * smoothstep(-.02,.01,rise));
        gl_Position = vec4(position.xy, 1., 1.);
      }
    `,
    fragmentShader: `
      varying vec2 screen;
      varying vec3 sunrise;
      uniform sampler2D gas;
      uniform float clock, aspect, pan, surge;
      uniform vec2 cursor;
      uniform vec4 tint;

      void main() {
        vec2 p = (screen - .5) * min(vec2(aspect / 1.6, 1.6 / aspect), vec2(1.));
        vec2 uv = .5 + p * (.86 - .04 * surge) + vec2(.063 * pan, -.03 * sin(pan * 3.14)) - cursor * .008;
        float t = clock * .075;
        vec2 flow = vec2(sin(uv.y * 17. + t + sin(uv.x * 11.)),
                         cos(uv.x * 16. - t + cos(uv.y * 14.)));
        vec3 clouds = texture2D(gas, uv + flow * .007).rgb;
        vec3 mist = texture2D(gas, uv * .91 + .043 - flow * .013 - cursor * .015 + vec2(.025 * pan, .012 * surge)).rgb;
        vec3 light = clouds * vec3(.83, .87, 1.) + mist.b * vec3(.015,.16,.18);
        light = mix(light, light.bgr * vec3(1., .56, .38), tint.x * .72);
        light = mix(light, light.b * vec3(.29,.86,.96), tint.y * .66);
        // Cool moonlit silver-white nebula mist for Luna orbit
        float silverLum = dot(clouds, vec3(.26, .48, .36)) + mist.b * .20;
        vec3 silverMist = vec3(.86, .90, .96) * pow(max(silverLum, 0.), 1.12) * .88
          + vec3(.62, .68, .78) * mist.r * .14;
        light = mix(light, silverMist, tint.z * .94);
        vec3 gold = vec3(1.,.58,.25)*silverLum*silverLum*.33 + vec3(.055,.085,.16)*silverLum;
        light = mix(light, gold, tint.w);
        float shade = smoothstep(.18, .51, screen.x + .33 * abs(screen.y - .55));
        float gain = mix(.22, .61, shade) * mix(.57, 1., smoothstep(.55, 1.2, aspect));
        gain *= .16 + .84 * smoothstep(.08, .34, screen.y);
        gain *= 1. - .5 * smoothstep(.82,.99,screen.y);
        gain *= 1. - .62 * (1. - smoothstep(.58,1.,aspect))
          * (1. - smoothstep(.06,.24,abs(screen.y-.36)));
        light *= gain * (1. - .68 * tint.z);
        vec2 disc = (screen - sunrise.xy) * vec2(aspect,1.);
        float r = length(disc);
        float glint = exp(-abs(disc.y)*900. - abs(disc.x)*17.);
        light += sunrise.z * (vec3(1.,.56,.21) * (.85 * exp(-r*34.) + .52 * glint)
          + vec3(1.,.89,.67) * 1.6 * exp(-r*150.));

        vec2 q = (screen - vec2(.33 - pan*.045, .854) - cursor*.003) * vec2(aspect,1.);
        if (length(q) < .065) {
          q = mat2(.88,-.48,.48,.88) * q;
          q.y *= 3.1;
          float dist = length(q) * 20.;
          float phase = atan(q.y, q.x + .00001) * 2. - log(.1 + dist) * 8. - clock * .054;
          float arms = pow(.5 + .5*cos(phase + .27*sin(q.x*900.)), 3.);
          light += (vec3(.43,.47,.86) * (.17 + .45*arms) * exp(-dist*2.6)
            + vec3(1.,.73,.56) * .85 * exp(-dist*9.)) * (1.-smoothstep(.7,1.25,dist));
        }
        float intensity = max(max(light.r,light.g),light.b);
        gl_FragColor = vec4(light / max(.001,min(1.,intensity)), min(1.,intensity));
      }
    `,
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  sky.frustumCulled = false;
  sky.renderOrder = -100;
  return sky;
}

export function createOrbiter() {
  const satellite = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9af9e });
  const foil = new THREE.MeshStandardMaterial({ color: 0xb37b39 });
  const cells = new THREE.MeshStandardMaterial({ color: 0x29467a, roughness: .36 });
  const chassis = new THREE.BoxGeometry();
  function block(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    const part = new THREE.Mesh(chassis, mat);
    part.scale.set(w, h, d);
    part.position.set(x, y, z);
    satellite.add(part);
  }
  block(foil, 0, 0, 0, .32, .32, .28);
  block(metal, 0, 0, 0, 1.94, .035, .035);
  block(metal, 0, .19, 0, .035, .2, .035);
  block(cells, 0, 0, .15, .18, .16, .025);
  block(metal, 0, -.123, .15, .31, .025, .035);
  block(metal, -.125, .24, 0, .012, .24, .012);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(.18, 16, 6), metal);
  dish.scale.y = .24;
  dish.position.y = .3;
  dish.rotation.z = -.43;
  satellite.add(dish);
  for (const side of [-1,1]) {
    block(metal, side*.67, 0, 0, .8, .28, .025);
    for (let i = 0; i < 4; i++) {
      block(cells, side*(.376 + i*.196), 0, .017, .18, .25, .016);
    }
  }
  return satellite;
}
