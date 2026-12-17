/**
 * Vizag With You — Full 3D Isometric Glassmorphic Blood Donation Network
 * Refined 1:1 visual match:
 * - Prominent 3-layer heart: convex blush-pink glass shell, narrow polished rose-gold rim,
 *   and vertex-shaded coral-red-to-peach curved liquid volume
 * - High-contrast pale blue-gray glass platforms, readable ECG shields, rounded glass pins & drops
 * - Paired coral tracks with rounded isometric bends & faint radially fading floor grid
 * - Constrained three-quarter rotation keeping full heart silhouette readable throughout
 */

(function () {
    let scene, camera, renderer, heroSection, sceneFrame;
    const mobileLayout = window.matchMedia('(max-width: 767px)');

    let stageGroup, networkGroup, heartGroup, heartLiquidGroup, heartWaveMesh, heartLight;
    let platformNodes = [];
    let energyPulses = [];
    let radarRings = [];
    let floatingParticles = [];
    let heartBubbles = [];

    // Reference three-quarter angle; constrained range keeps silhouette readable
    const BASE_YAW = 0.0;
    const BASE_PITCH = 0;
    let targetYaw = BASE_YAW;
    let currentYaw = BASE_YAW;
    let targetPitch = BASE_PITCH;
    let currentPitch = BASE_PITCH;
    let isDragging = false;
    let dragStartX = 0, dragStartY = 0;
    let dragBaseYaw = BASE_YAW, dragBasePitch = BASE_PITCH;
    let lastCursorActiveTime = 0;

    let clock = null;
    let isHeroVisible = true;
    let isDocHidden = false;
    let isReducedMotion = false;
    let isLoopRunning = false;
    let animFrameId = null;

    // -------------------------------------------------------------------------
    // 1. Studio Environment Map (Broad Soft Reflections, Controlled Contrast)
    // -------------------------------------------------------------------------
    function createStudioEnvMap(renderer) {
        const pmrem = new THREE.PMREMGenerator(renderer);
        pmrem.compileEquirectangularShader();

        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x687078);

        const boxGeo = new THREE.PlaneGeometry(10, 10);
        const topSoftbox = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0xFFFFFF, side: THREE.DoubleSide }));
        topSoftbox.position.set(1, 8, 3);
        topSoftbox.rotation.x = Math.PI / 2;
        envScene.add(topSoftbox);

        const warmKey = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0xFFD8C8, side: THREE.DoubleSide }));
        warmKey.position.set(8, 3, 5);
        warmKey.lookAt(0, 0, 0);
        envScene.add(warmKey);

        const coolFill = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0x8ea8ba, side: THREE.DoubleSide }));
        coolFill.position.set(-8, 2, -4);
        coolFill.lookAt(0, 0, 0);
        envScene.add(coolFill);

        const envRT = pmrem.fromScene(envScene, 0.045);
        pmrem.dispose();
        return envRT.texture;
    }

    // -------------------------------------------------------------------------
    // 2. Soft Radial Textures & Custom Geometries
    // -------------------------------------------------------------------------
    function createGlowTexture(rgbString) {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
        grad.addColorStop(0, `rgba(${rgbString}, 0.85)`);
        grad.addColorStop(0.35, `rgba(${rgbString}, 0.40)`);
        grad.addColorStop(0.7, `rgba(${rgbString}, 0.10)`);
        grad.addColorStop(1, `rgba(${rgbString}, 0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, size, size);
        return new THREE.CanvasTexture(canvas);
    }

    function createHeartShape(scale) {
        const s = scale || 1;
        const shape = new THREE.Shape();
        shape.moveTo(0, -0.98 * s);
        shape.bezierCurveTo(-0.34 * s, -0.76 * s, -1.04 * s, -0.22 * s, -1.04 * s, 0.36 * s);
        shape.bezierCurveTo(-1.04 * s, 0.86 * s, -0.62 * s, 1.06 * s, -0.30 * s, 0.96 * s);
        shape.bezierCurveTo(-0.12 * s, 0.90 * s, -0.03 * s, 0.68 * s, 0, 0.50 * s);
        shape.bezierCurveTo(0.03 * s, 0.68 * s, 0.12 * s, 0.90 * s, 0.30 * s, 0.96 * s);
        shape.bezierCurveTo(0.62 * s, 1.06 * s, 1.04 * s, 0.86 * s, 1.04 * s, 0.36 * s);
        shape.bezierCurveTo(1.04 * s, -0.22 * s, 0.34 * s, -0.76 * s, 0, -0.98 * s);
        return shape;
    }

    function createHeartGeometry(scale, depth, bevelSize) {
        const shape = createHeartShape(1);
        const geo = new THREE.ExtrudeGeometry(shape, {
            depth: depth || 0.48,
            bevelEnabled: true,
            bevelSegments: 16,
            steps: 2,
            bevelSize: bevelSize || 0.18,
            bevelThickness: bevelSize || 0.18
        });
        geo.center();
        geo.scale(scale, scale, scale);
        geo.computeVertexNormals();
        return geo;
    }

    function createHeartRimGeometry(scale, depth) {
        const outer = createHeartShape(1);
        const hole = createHeartShape(0.965);
        outer.holes.push(hole);
        const geo = new THREE.ExtrudeGeometry(outer, {
            curveSegments: 40, depth: depth || 0.10,
            bevelEnabled: true,
            bevelSegments: 5,
            steps: 1,
            bevelSize: 0.02,
            bevelThickness: 0.02
        });
        geo.center();
        geo.scale(scale, scale, scale);
        geo.computeVertexNormals();
        return geo;
    }

    // Vertex-shaded coral-red (bottom) to warm peach (top wave) liquid volume
    // Stacked elliptical sections follow the taper of the vessel. The top row is
    // capped with a curved surface whose crest continues around the front face.
    function createHeartLiquidGeometry(radius) {
        const p=[], faces=[], rings=34, steps=96;
        for(let row=0; row<=rings; row++){
            const t=row/rings, w=0.018+0.95*Math.sin(t*1.40);
            for(let col=0; col<steps; col++){
                const a=col*2*Math.PI/steps, x=w*Math.cos(a);
                const z=0.24*Math.sin(a)*Math.sin(t*1.95);
                const wave=0.14-0.16*Math.sin(3.1*x)+0.35*z;
                p.push(x*radius, radius*(-0.93+t*(0.93+wave)), z*radius);
                if(row<rings){
                    const i=row*steps+col, j=row*steps+(col+1)%steps;
                    faces.push(i,i+steps,j,j,i+steps,j+steps);
                }
            }
        }
        for(let col=0;col<steps/2;col++){
            const base=rings*steps, front=base+col, next=front+1;
            const back=base+(steps-col)%steps, other=base+steps-col-1;
            faces.push(front,next,back,back,next,other);
        }
        const geo=new THREE.BufferGeometry();
        geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
        geo.setIndex(faces); geo.computeVertexNormals(); return geo;
    }

    // Studio reflections on bevels and a colored optical edge. Generated in
    // view space so highlights move as the actual 3D meshes turn.
    function polishedGlass(light, dark, opacity) {
        return new THREE.ShaderMaterial({
            uniforms:{light:{value:new THREE.Color(light)},dark:{value:new THREE.Color(dark)},alpha:{value:opacity}},
            transparent:true,depthWrite:false,side:THREE.DoubleSide,
            vertexShader:`varying vec3 n,e,p;
              void main(){p=position;vec4 v=modelViewMatrix*vec4(position,1.);
              n=normalMatrix*normal;e=-v.xyz;gl_Position=projectionMatrix*v;}`,
            fragmentShader:`varying vec3 n,e,p; uniform vec3 light,dark; uniform float alpha;
              void main(){vec3 N=normalize(n),V=normalize(e);if(dot(N,V)<0.)N=-N;
              vec3 r=reflect(-V,N);float f=pow(1.-abs(dot(N,V)),1.55);
              float glint=exp(-13.*abs(r.x+.52*r.y+.36))+.6*exp(-18.*abs(r.y-.73));
              float density=clamp(.16+.70*f+.18*sin(7.*p.y-2.*p.x),0.,1.);
              vec3 c=mix(light,dark,density);
              gl_FragColor=vec4(mix(c,vec3(1.,.98,.95),min(1.,glint)),min(.98,alpha+.35*f+.12*glint));}`
        });
    }

    function createRoundedTileGeometry(width, height, radius, depth) {
        const x = -width / 2;
        const y = -height / 2;
        const shape = new THREE.Shape();
        shape.moveTo(x + radius, y);
        shape.lineTo(x + width - radius, y);
        shape.quadraticCurveTo(x + width, y, x + width, y + radius);
        shape.lineTo(x + width, y + height - radius);
        shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        shape.lineTo(x + radius, y + height);
        shape.quadraticCurveTo(x, y + height, x, y + height - radius);
        shape.lineTo(x, y + radius);
        shape.quadraticCurveTo(x, y, x + radius, y);

        const geo = new THREE.ExtrudeGeometry(shape, {
            depth: depth,
            bevelEnabled: true,
            bevelSegments: 6,
            steps: 1,
            bevelSize: 0.036,
            bevelThickness: 0.036
        });
        geo.center();
        geo.rotateX(-Math.PI / 2);
        geo.computeVertexNormals();
        return geo;
    }

    function createDropletGeometry(scale) {
        const pts = [];
        const steps = 28;
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const y = (t - 0.38) * 1.4;
            const r = Math.sin(t * Math.PI) * Math.pow(1 - t, 0.42) * 0.62;
            pts.push(new THREE.Vector2(Math.max(0.001, r * scale), y * scale));
        }
        const geo = new THREE.LatheGeometry(pts, 32);
        geo.computeVertexNormals();
        return geo;
    }

    function createShieldGeometry(scale, depth) {
        const s = scale || 1;
        const shape = new THREE.Shape();
        shape.moveTo(0, 0.72 * s);
        shape.quadraticCurveTo(0.32*s,0.51*s,0.58*s,0.52*s);
        shape.quadraticCurveTo(0.60 * s, -0.18 * s, 0, -0.72 * s);
        shape.quadraticCurveTo(-0.60 * s, -0.18 * s, -0.58 * s, 0.52 * s);
        shape.quadraticCurveTo(-0.27*s,0.52*s,0,0.72*s);
        shape.closePath();

        const geo = new THREE.ExtrudeGeometry(shape, {
            depth: depth || 0.16 * s,
            bevelEnabled: true,
            bevelSegments: 6,
            steps: 1,
            bevelSize: 0.04 * s,
            bevelThickness: 0.04 * s
        });
        geo.center();
        geo.computeVertexNormals();
        return geo;
    }

    function createPinGeometry(scale) {
        const s = scale || 1;
        const shape = new THREE.Shape();
        shape.moveTo(0, -0.78 * s);
        shape.bezierCurveTo(0.32 * s, -0.35 * s, 0.52 * s, 0.05 * s, 0.52 * s, 0.32 * s);
        shape.absarc(0, 0.32 * s, 0.52 * s, 0, Math.PI, false);
        shape.bezierCurveTo(-0.52 * s, 0.05 * s, -0.32 * s, -0.35 * s, 0, -0.78 * s);

        const hole = new THREE.Path();
        hole.absarc(0, 0.32 * s, 0.29 * s, 0, Math.PI * 2, true);
        shape.holes.push(hole);

        const geo = new THREE.ExtrudeGeometry(shape, {
            curveSegments: 40, depth: 0.27 * s,
            bevelEnabled: true,
            bevelSegments: 7,
            steps: 1,
            bevelSize: 0.038 * s,
            bevelThickness: 0.038 * s
        });
        geo.center();
        geo.computeVertexNormals();
        return geo;
    }

    // -------------------------------------------------------------------------
    // 3. Build Scene Objects
    // -------------------------------------------------------------------------
    function buildIsometricGrid(parent) {
        const gridGroup = new THREE.Group();
        gridGroup.position.y = -0.46;
        gridGroup.rotation.y = Math.PI / 4;

        const size = 6.6;
        const divisions = 24;
        const step = size / divisions;
        const half = size / 2;
        const vertices = [];
        const colors = [];

        const innerCol = new THREE.Color(0xC5CFD8);
        const outerCol = new THREE.Color(0xf2f5f8);

        function pushSeg(x1, z1, x2, z2) {
            const segs = 8;
            for (let s = 0; s < segs; s++) {
                const t0 = s / segs;
                const t1 = (s + 1) / segs;
                const ax = x1 + (x2 - x1) * t0;
                const az = z1 + (z2 - z1) * t0;
                const bx = x1 + (x2 - x1) * t1;
                const bz = z1 + (z2 - z1) * t1;

                const d0 = Math.min(1, Math.hypot(ax, az) / (half * 0.96));
                const d1 = Math.min(1, Math.hypot(bx, bz) / (half * 0.96));

                const c0 = innerCol.clone().lerp(outerCol, Math.pow(d0, 1.3));
                const c1 = innerCol.clone().lerp(outerCol, Math.pow(d1, 1.3));

                vertices.push(ax, 0, az, bx, 0, bz);
                colors.push(c0.r, c0.g, c0.b, c1.r, c1.g, c1.b);
            }
        }

        for (let i = 0; i <= divisions; i++) {
            const p = -half + i * step;
            pushSeg(-half, p, half, p);
            pushSeg(p, -half, p, half);
        }

        const gridGeo = new THREE.BufferGeometry();
        gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        gridGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        const gridMat = new THREE.LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.20
        });
        gridGroup.add(new THREE.LineSegments(gridGeo, gridMat));

        const rayVerts = [
            -3.0, 0.01, 0, 3.0, 0.01, 0,
            0, 0.01, -3.0, 0, 0.01, 3.0
        ];
        const rayGeo = new THREE.BufferGeometry();
        rayGeo.setAttribute('position', new THREE.Float32BufferAttribute(rayVerts, 3));
        const rayMat = new THREE.LineBasicMaterial({
            color: 0xEE8B72,
            transparent: true,
            opacity: 0.14
        });
        gridGroup.add(new THREE.LineSegments(rayGeo, rayMat));

        const dotGeo = new THREE.CircleGeometry(0.022, 10);
        dotGeo.rotateX(-Math.PI / 2);
        const dotMat = new THREE.MeshBasicMaterial({ color: 0xB2BECA, transparent: true, opacity: 0.55 });
        [[-1.85, 1.15], [1.25, -1.85], [1.8, 1.25], [-1.35, -1.75]].forEach(([bx, bz]) => {
            for (let ix = 0; ix < 3; ix++) {
                for (let iz = 0; iz < 3; iz++) {
                    const d = new THREE.Mesh(dotGeo, dotMat);
                    d.position.set(bx + ix * 0.13, 0.015, bz + iz * 0.13);
                    gridGroup.add(d);
                }
            }
        });

        parent.add(gridGroup);
    }

    // Closed convex lens with a smoothly domed face and a rounded heart-shaped edge.
    function heartLens(radius) {
        const outline = createHeartShape(1).getSpacedPoints(160).slice(0, -1);
        const vertices = [], triangles = [];
        const rows = 48, count = outline.length;
        for (let row = 0; row <= rows; row++) {
            const phi = Math.PI * row / rows;
            const spread = Math.pow(Math.sin(phi), 0.45);
            for (let i = 0; i < count; i++) {
                const p = outline[i];
                vertices.push(radius * spread * p.x, radius * spread * p.y,
                    radius * 0.39 * Math.cos(phi));
                if (row < rows) {
                    const a = row * count + i, b = row * count + (i + 1) % count;
                    triangles.push(a, b + count, a + count, a, b, b + count);
                }
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        geo.setIndex(triangles);
        geo.computeVertexNormals();
        return geo;
    }

    function buildCentralHeart(parent) {
        heartGroup = new THREE.Group();
        heartGroup.position.set(0, 0.72, 0);
        heartGroup.rotation.y = -0.53;

        // Prominent heart scale (0.84) matching reference proportions
        const HS = 0.96;

        // 1. Narrow polished rose-gold band wrapping the side thickness
        const rimGeo = createHeartRimGeometry(HS * 1.002, 0.085);
        const rimMat = new THREE.MeshStandardMaterial({
            color: 0xffbf84,
            metalness: 0.68,
            roughness: 0.16,
            emissive: 0x7D3314,
            emissiveIntensity: 0.26,
            envMapIntensity: 1.4
        });
        rimMat.onBeforeCompile = shader => {
            
            shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `
                vec3 R=reflect(-normalize(vViewPosition),normalize(normal));
                float stripe=exp(-7.*abs(R.x+.5*R.y+.32));
                gl_FragColor.rgb=mix(vec3(.80,.40,.22),vec3(1.,.84,.54),.48+.38*R.y);
                gl_FragColor.rgb+=vec3(.34,.30,.24)*stripe;`);
        };
        const rimMesh = new THREE.Mesh(rimGeo, rimMat);
        rimMesh.renderOrder = 2;
        heartGroup.add(rimMesh);
        const rearEdge = new THREE.Mesh(createHeartRimGeometry(HS * 0.985, 0.145),
            new THREE.MeshPhysicalMaterial({color: 0xbf463b, metalness: 0.42, roughness: 0.23, clearcoat: 0.9}));
        rearEdge.position.z = -0.115;
        heartGroup.add(rearEdge);

        // 2. Continuous gently convex translucent pink outer glass shell (single clean layer)
        const glassGeo = heartLens(HS);
        const glassMat = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, side: THREE.DoubleSide,
            vertexShader: `varying vec3 n; varying vec3 eye;
                void main(){ vec4 p=modelViewMatrix*vec4(position,1.);
                n=normalMatrix*normal; eye=-p.xyz; gl_Position=projectionMatrix*p; }`,
            fragmentShader: `varying vec3 n; varying vec3 eye;
                void main(){ vec3 v=normalize(eye), N=normalize(n);
                if(dot(N,v)<0.) N=-N;
                float edge=pow(1.-max(0.,dot(N,v)),1.8);
                vec3 r=reflect(-v,N);
                float band=r.x+.45*r.y+.42;
                float strip=.48*exp(-28.*band*band)+.48*exp(-75.*abs(band));
                strip*=smoothstep(-.65,.45,r.y);
                vec3 pink=mix(vec3(1.,0.74,0.72),vec3(0.86,0.30,0.27),edge);
                gl_FragColor=vec4(mix(pink,vec3(1.,0.96,0.85),strip),
                    0.17+0.53*edge+0.39*strip); }`
        });
        const glassMesh = new THREE.Mesh(glassGeo, glassMat);
        glassMesh.renderOrder = 4;
        heartGroup.add(glassMesh);

        // 4. Saturated coral-red liquid core (gradient to coral-peach at top wave) strictly inside shell
        heartLiquidGroup = new THREE.Group();
        const liquidGeo = createHeartLiquidGeometry(HS * 0.94, 0.29);
        const liquidMat = new THREE.ShaderMaterial({side:THREE.DoubleSide,
            vertexShader: `varying vec3 p; varying vec3 n;
                void main(){p=position; n=normalMatrix*normal;
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
            fragmentShader: `varying vec3 p; varying vec3 n;
                void main(){
                    float height=smoothstep(-0.65,0.42,p.y);
                    vec3 c=mix(vec3(0.65,0.055,0.085),vec3(1.,0.61,0.42),height);
                    float crest=0.10-0.16*sin(3.1*p.x)+0.35*p.z;
                    float ribbon=exp(-28.*abs(p.y-crest));
                    float sheen=exp(-8.*length((p.xy-vec2(-0.35,0.13))*vec2(1.,2.2)));
                    float redPool=exp(-dot((p.xy-vec2(.16,-.36))*vec2(2.7,4.2),(p.xy-vec2(.16,-.36))*vec2(2.7,4.2)));
                    c=mix(c,vec3(.84,.115,.15),.60*redPool);
                    c+=vec3(.24,.30,.23)*(ribbon+sheen);
                    vec3 N=normalize(n); c+=vec3(.33,.19,.10)*pow(max(0.,dot(N,normalize(vec3(-.45,.62,.65)))),16.);
                    float spot=exp(-65.*length(p.xy-vec2(-.48,.12)))+exp(-55.*length(p.xy-vec2(.34,-.31)));
                    float baseGlow=exp(-7.*length((p.xy-vec2(.18,-.57))*vec2(1.,.8)));
                    c+=vec3(1.4,1.15,.95)*spot+vec3(.26,.10,.05)*baseGlow;
                    gl_FragColor=vec4(c,1.);}`
        });
        const liquidMesh = new THREE.Mesh(liquidGeo, liquidMat);
        liquidMesh.renderOrder = 1;
        heartLiquidGroup.add(liquidMesh);

        heartGroup.add(heartLiquidGroup);

        // 5. Rising micro-bubbles inside the coral liquid
        const bubbleGeo = new THREE.SphereGeometry(0.024, 10, 10);
        for (let b = 0; b < 5; b++) {
            const bMat = new THREE.MeshBasicMaterial({
                color: 0xFFE3D6,
                transparent: true,
                opacity: 0.9
            });
            const bMesh = new THREE.Mesh(bubbleGeo, bMat);
            heartGroup.add(bMesh);
            heartBubbles.push({
                mesh: bMesh,
                x: (Math.random() - 0.5) * 0.58,
                z: (Math.random() - 0.5) * 0.16,
                phase: Math.random(),
                speed: 0.35 + Math.random() * 0.35,
                scale: 0.6 + Math.random() * 0.6
            });
        }

        // 6. Restrained warm coral point light & soft base glow
        heartLight = new THREE.PointLight(0xFF5D3D, 1.05, 5.2);
        heartLight.position.set(0, 0.05, 0.45);
        heartGroup.add(heartLight);

        const auraMat = new THREE.SpriteMaterial({
            map: createGlowTexture('245, 92, 64'),
            transparent: true,
            opacity: 0.42,
            depthWrite: false
        });
        const auraSprite = new THREE.Sprite(auraMat);
        auraSprite.scale.set(2.4, 2.4, 1);
        auraSprite.position.set(0, -0.68, 0);
        heartGroup.add(auraSprite);

        const cast = new THREE.Mesh(new THREE.PlaneGeometry(2.35,1.7),
            new THREE.MeshBasicMaterial({map:createGlowTexture('214,108,103'),transparent:true,opacity:.47,depthWrite:false}));
        cast.rotation.x=-Math.PI/2;cast.position.set(.10,-.42,.16);cast.renderOrder=-2;
        parent.add(cast,heartGroup);
    }

    function createPlatformTile(x, z, size) {
        const tileGroup = new THREE.Group();
        tileGroup.position.set(x, -0.34, z);

        // Soft cool slate contact shadow for depth against pearl-white background
        const shadowMat = new THREE.SpriteMaterial({
            map: createGlowTexture('88, 104, 122'),
            transparent: true,
            opacity: 0.48,
            depthWrite: false
        });
        const shadowSprite = new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:shadowMat.map,transparent:true,opacity:.66,depthWrite:false}));
        shadowSprite.rotation.x=-Math.PI/2;
        shadowSprite.scale.set(size * 1.75, size * 1.75, 1);
        shadowSprite.position.set(.055,-.115,.075); shadowSprite.renderOrder=-2;
        tileGroup.add(shadowSprite);

        // Pale blue-gray glass border + frosted pale blue-gray top (prevents white blowout)
        const tileGeo = createRoundedTileGeometry(size*.93, size*.93, 0.11, 0.108);
        tileGeo.rotateY(Math.PI/4);
        const sideMat = polishedGlass(0xcce2ed, 0x6594ac, 0.57);
        const topMat = polishedGlass(0xf5fafc, 0xb0c9d8, 0.73);
        tileGroup.add(new THREE.Mesh(tileGeo, [topMat, sideMat]));
        const foot = new THREE.Mesh(createRoundedTileGeometry(size*.87,size*.87,.1,.035),sideMat);
        foot.rotation.y=Math.PI/4; foot.position.y=-.073;
        tileGroup.add(foot);

        // Crisp beveled contour lines
        const edgeGeo = new THREE.EdgesGeometry(tileGeo, 26);
        const edgeMat = new THREE.LineBasicMaterial({
            color: 0x6F8499,
            transparent: true,
            opacity: 0.42
        });
        tileGroup.add(new THREE.LineSegments(edgeGeo, edgeMat));

        return tileGroup;
    }

    function buildShieldNode(x, z) {
        const group = createPlatformTile(x, z, 0.82);

        // Outer beveled pale blue-gray shield body
        const shieldMat = polishedGlass(0xc4e0ed, 0x5988a2, 0.64);
        const shieldMesh = new THREE.Mesh(createShieldGeometry(0.48, 0.16), shieldMat);
        shieldMesh.scale.set(.85, 1, 1.4);
        shieldMesh.position.y = 0.47;
        group.add(shieldMesh);

        // Blush-tinted inner shield face for layered contrast
        const innerMat = polishedGlass(0xfbf1eb, 0xbacddc, 0.77);
        const innerMesh = new THREE.Mesh(createShieldGeometry(0.38, 0.175), innerMat);
        innerMesh.scale.set(.85, 1, 1.4);
        innerMesh.position.y = 0.47;
        group.add(innerMesh);

        // Saturated coral heart mounted cleanly on both front & back shield faces
        const heartOutline = createHeartShape(0.154).getSpacedPoints(60)
            .map(p => new THREE.Vector3(p.x, p.y + 0.49, 0));
        const emblem = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(heartOutline), 60, 0.012, 6, false);
        const ink = new THREE.MeshStandardMaterial({color: 0xb64635, roughness: 0.35});
        [-0.17, 0.17].forEach(z => {
            const line = new THREE.Mesh(emblem, ink);
            line.scale.x = .85;
            line.position.z = z;
            group.add(line);
        });

        // Clearly readable crisp white ECG heartbeat line on top of the coral heart
        const ecgCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(-0.15, 0.49, 0),
            new THREE.Vector3(-0.075, 0.49, 0),
            new THREE.Vector3(-0.025, 0.59, 0),
            new THREE.Vector3(0.025, 0.40, 0),
            new THREE.Vector3(0.075, 0.53, 0),
            new THREE.Vector3(0.15, 0.49, 0)
        ]);
        const ecgGeo = new THREE.TubeGeometry(ecgCurve, 24, 0.015, 6, false);
        const ecgMat = ink;
        [-0.17, 0.17].forEach(zOff => {
            const line = new THREE.Mesh(ecgGeo, ecgMat);
            line.scale.x = .85;
            line.position.z = zOff;
            group.add(line);
        });

        group.rotation.y = -.32;
        return group;
    }

    function buildLocationPinNode(x, z) {
        const group = new THREE.Group();
        group.position.set(x, -0.34, z);

        // Soft contact shadow under pin
        const shadowMat = new THREE.SpriteMaterial({
            map: createGlowTexture('235, 82, 56'),
            transparent: true,
            opacity: 0.42,
            depthWrite: false
        });
        const shadowSprite = new THREE.Mesh(new THREE.PlaneGeometry(1,1),new THREE.MeshBasicMaterial({map:shadowMat.map,transparent:true,opacity:.66,depthWrite:false}));
        shadowSprite.rotation.x=-Math.PI/2;
        shadowSprite.scale.set(1.1, 1.1, 1);
        shadowSprite.position.y = -0.10;
        group.add(shadowSprite);

        // Fine concentric coral location rings
        for (let r = 0; r < 3; r++) {
            const inner = 0.23 + r * 0.12;
            const ringGeo = new THREE.RingGeometry(inner, inner + 0.018, 36);
            ringGeo.rotateX(-Math.PI / 2);
            const ringMat = new THREE.MeshBasicMaterial({
                color: 0xE64028,
                transparent: true,
                opacity: 0.65 - r * 0.18,
                side: THREE.DoubleSide
            });
            const ring = new THREE.Mesh(ringGeo, ringMat);
            ring.position.y = -0.09;
            group.add(ring);
            radarRings.push({ mesh: ring, offset: r * 0.33 });
        }

        // Rounded pale blue-gray glass teardrop pin
        const pinMat = polishedGlass(0xffe6df, 0x937d91, 0.68);
        const pinMesh = new THREE.Mesh(createPinGeometry(0.59), pinMat);
        pinMesh.scale.set(.82, 1, 1.42);
        pinMesh.position.y = 0.45;
        group.add(pinMesh);

        // Recessed blush ring + saturated coral center sphere
        const coreGeo = new THREE.SphereGeometry(0.082, 32, 24);
        const coreMat = new THREE.MeshStandardMaterial({
            color: 0xE6341C,
            emissive: 0xA81808,
            emissiveIntensity: 0.48,
            roughness: 0.22
        });
        const coreMesh = new THREE.Mesh(coreGeo, coreMat);
        coreMesh.position.set(0, 0.62, 0);
        group.add(coreMesh);
        const bezel=new THREE.Mesh(new THREE.TorusGeometry(.109,.017,12,64),polishedGlass(0xffc9b2,0xc14c43,.86));
        bezel.position.set(0,.62,.09);group.add(bezel);

        group.rotation.y = -0.45;
        return group;
    }

    function buildDropletNode(x, z) {
        const group = createPlatformTile(x, z, 0.68);
        const dropGeo = createDropletGeometry(0.48);
        const dropMat = polishedGlass(0xffb9ac, 0xc64a43, 0.56);
        const dropMesh = new THREE.Mesh(dropGeo, dropMat);
        dropMesh.position.y = 0.36;
        group.add(dropMesh);

        const innerDrop = new THREE.Mesh(
            createDropletGeometry(0.29),
            new THREE.MeshStandardMaterial({
                color: 0xDE2C16,
                emissive: 0xA81606,
                emissiveIntensity: 0.55
            })
        );
        innerDrop.position.y = 0.34;
        group.add(innerDrop);

        return group;
    }

    function buildBeaconNode(x, z) {
        const group = createPlatformTile(x, z, 0.68);
        const cylGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.38, 24);
        const cylMat = new THREE.MeshPhysicalMaterial({
            color: 0xF58068,
            emissive: 0xD93218,
            emissiveIntensity: 0.38,
            transparent: true,
            opacity: 0.74,
            roughness: 0.1,
            clearcoat: 1.0,
            envMapIntensity: 1.0
        });
        const cyl = new THREE.Mesh(cylGeo, cylMat);
        cyl.position.y = 0.27;
        group.add(cyl);
        return group;
    }

    function buildGraphNode(x, z, withTile) {
        const group = withTile ? createPlatformTile(x, z, 0.68) : new THREE.Group();
        if (!withTile) group.position.set(x, -0.34, z);

        const pts = [
            new THREE.Vector3(-0.24, 0.22, 0.05),
            new THREE.Vector3(-0.08, 0.38, -0.05),
            new THREE.Vector3(0.08, 0.25, 0.06),
            new THREE.Vector3(0.22, 0.42, -0.04),
            new THREE.Vector3(0.32, 0.28, 0.04)
        ];
        const dotGeo = new THREE.SphereGeometry(0.054, 14, 14);
        const dotMat = new THREE.MeshStandardMaterial({
            color: 0xE63C24,
            emissive: 0xB01C0A,
            emissiveIntensity: 0.5
        });
        pts.forEach(p => {
            const m = new THREE.Mesh(dotGeo, dotMat);
            m.position.copy(p);
            group.add(m);
        });

        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const lineMat = new THREE.LineBasicMaterial({ color: 0xD94E34 });
        group.add(new THREE.Line(lineGeo, lineMat));
        return group;
    }

    function buildGlassCubeNode(x, z) {
        const group = createPlatformTile(x, z, 0.46);
        const cubeGeo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
        const cubeMat = new THREE.MeshPhysicalMaterial({
            color: 0x8ea8ba,
            roughness: 0.14,
            clearcoat: 0.9,
            envMapIntensity: 1.0
        });
        const cube = new THREE.Mesh(cubeGeo, cubeMat);
        cube.position.y = 0.21;
        cube.rotation.y = Math.PI / 4;
        group.add(cube);
        return group;
    }

    function buildRelayDiscNode(x, z) {
        const group = new THREE.Group();
        group.position.set(x, -0.40, z);
        const discGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.07, 24);
        const discMat = new THREE.MeshPhysicalMaterial({
            color: 0x8ea8ba,
            roughness: 0.18,
            clearcoat: 0.85,
            envMapIntensity: 0.95
        });
        group.add(new THREE.Mesh(discGeo, discMat));

        const coreDot = new THREE.Mesh(
            new THREE.CylinderGeometry(0.06, 0.06, 0.08, 16),
            new THREE.MeshStandardMaterial({ color: 0xE63C24, emissive: 0xB01C0A, emissiveIntensity: 0.45 })
        );
        group.add(coreDot);
        return group;
    }

    function buildNetworkConnections(parent, mainAnchors) {
        // Paired coral tracks with rounded isometric bends
        const outerTrackMat = new THREE.MeshPhysicalMaterial({
            color: 0xF29482,
            transparent: true,
            opacity: 0.45,
            roughness: 0.1,
            clearcoat: 0.9,
            depthWrite: false
        });

        const innerTrackMat = new THREE.MeshStandardMaterial({
            color: 0xE63E26,
            emissive: 0xB81E0A,
            emissiveIntensity: 0.42,
            roughness: 0.24
        });

        const bloomBands = [[.041,.12],[.062,.06],[.086,.025]].map(([radius,opacity]) => ({
            radius, material: new THREE.MeshBasicMaterial({color:0xff745e,transparent:true,opacity,depthWrite:false})
        }));
        const pulseGeo = new THREE.SphereGeometry(0.02, 12, 12);

        mainAnchors.forEach((a, idx) => {
            const start = new THREE.Vector3(a.x, -0.32, a.z);
            const elbow1 = new THREE.Vector3(a.x * 0.54, -0.32, a.z);
            const elbow2 = new THREE.Vector3(a.x * 0.54, -0.32, a.z * 0.24 + (idx % 2 === 0 ? 0.16 : -0.16));
            const end = new THREE.Vector3(0, 0.14, 0);

            const corners=[start,elbow1,elbow2,end];
            const roundedRoute = points => {
                const route=new THREE.CurvePath();
                let from=points[0];
                for(let i=1;i<points.length-1;i++){
                    const corner=points[i];
                    const before=corner.clone().lerp(points[i-1],.30);
                    const after=corner.clone().lerp(points[i+1],.32);
                    route.add(new THREE.LineCurve3(from,before));
                    route.add(new THREE.QuadraticBezierCurve3(before,corner,after));
                    from=after;
                }
                route.add(new THREE.LineCurve3(from,points[points.length-1]));
                return route;
            };
            const curve=roundedRoute(corners);
            for (const band of bloomBands) {
                const halo = new THREE.Mesh(new THREE.TubeGeometry(curve,64,band.radius,6,false),band.material);
                halo.renderOrder=-1;
                parent.add(halo);
            }

            // Primary coral track + translucent outer sheath
            parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 72, 0.025, 10, false), outerTrackMat));
            parent.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 72, 0.010, 8, false), innerTrackMat));

            // Paired parallel thin coral track offset slightly on floor
            const offsetSign = idx % 2 === 0 ? 1 : -1;
            const pairedCurve = roundedRoute(corners.map(p => p.clone().add(new THREE.Vector3(0.065 * offsetSign, 0, -0.045 * offsetSign))));
            parent.add(new THREE.Mesh(new THREE.TubeGeometry(pairedCurve, 64, 0.007, 6, false), innerTrackMat));

            for (let p = 0; p < 2; p++) {
                const pMat = new THREE.MeshBasicMaterial({
                    color: 0xFF9C84,
                    transparent: true,
                    opacity: 0.92
                });
                const pulseMesh = new THREE.Mesh(pulseGeo, pMat);
                parent.add(pulseMesh);
                energyPulses.push({
                    mesh: pulseMesh,
                    curve,
                    offset: (idx * 0.16 + p * 0.5) % 1.0,
                    speed: 0.30 + (idx % 3) * 0.04
                });
            }
        });
    }

    function buildFloatingParticles(parent) {
        const pGeo = new THREE.SphereGeometry(0.022, 8, 8);
        for (let i = 0; i < 6; i++) {
            const mat = new THREE.MeshBasicMaterial({
                color: i % 2 === 0 ? 0xE85438 : 0xF2A08E,
                transparent: true,
                opacity: 0.52
            });
            const mesh = new THREE.Mesh(pGeo, mat);
            const angle = Math.random() * Math.PI * 2;
            const radius = 0.95 + Math.random() * 1.9;
            const baseY = 0.1 + Math.random() * 1.35;
            mesh.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
            parent.add(mesh);
            floatingParticles.push({
                mesh,
                baseY,
                speed: 0.8 + Math.random() * 0.9,
                phase: Math.random() * Math.PI * 2
            });
        }
    }

    // -------------------------------------------------------------------------
    // 4. Lifecycle, Responsive Framing, Constrained Rotation & Loop
    // -------------------------------------------------------------------------
    function updateResponsiveStage() {
        if (!stageGroup || !camera || !sceneFrame) return;
        const w = sceneFrame.clientWidth || window.innerWidth;

        const aspect=w/Math.max(1,sceneFrame.clientHeight);
        const mobile=mobileLayout.matches;
        const span=mobile ? 6.2/aspect : Math.max(5.45,10.4/aspect);
        const width=span*aspect;
        camera.left=-width/2; camera.right=width/2; camera.top=span/2; camera.bottom=-span/2;
        camera.position.set(0,5.8,8.5);camera.lookAt(0,0.08,0);
        camera.updateProjectionMatrix();
        stageGroup.position.set(mobile ? 0 : width*.217,0,0);
        stageGroup.scale.setScalar(mobile ? 0.94 : 0.86);
    }

    function onResize() {
        if (!sceneFrame || !renderer || !camera) return;
        const w = sceneFrame.clientWidth || window.innerWidth;
        const h = sceneFrame.clientHeight || 540;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        updateResponsiveStage();
    }

    function startLoop() {
        if (isLoopRunning || isDocHidden || !isHeroVisible || isReducedMotion) return;
        isLoopRunning = true;
        clock.getDelta();
        animate();
    }

    function stopLoop() {
        isLoopRunning = false;
        if (animFrameId) {
            cancelAnimationFrame(animFrameId);
            animFrameId = null;
        }
    }

    function animate() {
        if (!isLoopRunning || isDocHidden || !isHeroVisible || isReducedMotion) {
            isLoopRunning = false;
            return;
        }
        animFrameId = requestAnimationFrame(animate);

        const elapsed = clock.getElapsedTime();

        if (!isDragging && performance.now() - lastCursorActiveTime > 2200) {
            targetYaw = BASE_YAW + Math.sin(elapsed * 0.45) * 0.035;
            targetPitch = BASE_PITCH + Math.cos(elapsed * 0.35) * 0.03;
        }

        const yawDelta = targetYaw - currentYaw;
        currentYaw += yawDelta * 0.065;
        currentPitch += (targetPitch - currentPitch) * 0.065;

        if (networkGroup) {
            networkGroup.rotation.y = currentYaw;
            networkGroup.rotation.x = currentPitch;
        }

        const beat = Math.exp(-Math.pow(((elapsed * 0.95) % 1 - 0.2) * 14, 2));
        if (heartGroup) {
            const s = 1.0 + beat * 0.06;
            heartGroup.scale.setScalar(s);
            heartGroup.position.y = 0.72 + Math.sin(elapsed * 1.6) * 0.035;
        }

        if (heartLiquidGroup) {
            heartLiquidGroup.rotation.z = Math.sin(elapsed * 2.0) * 0.055 + Math.max(-0.1, Math.min(0.1, yawDelta * 0.4));
        }

        if (heartWaveMesh) {
            heartWaveMesh.rotation.y = Math.sin(elapsed * 1.5) * 0.08;
        }

        if (heartLight) {
            heartLight.intensity = 1.05 + beat * 0.55;
        }

        heartBubbles.forEach(b => {
            const u = (elapsed * b.speed + b.phase) % 1.0;
            b.mesh.position.set(b.x + Math.sin(elapsed * 3 + b.phase * 6) * 0.025, -0.52 + u * 0.48, b.z);
            b.mesh.material.opacity = Math.sin(u * Math.PI) * 0.85;
            b.mesh.scale.setScalar(b.scale * (1 - u * 0.35));
        });

        platformNodes.forEach((node, idx) => {
            node.position.y = -0.34 + Math.sin(elapsed * 1.5 + idx * 0.9) * 0.02;
        });

        radarRings.forEach(r => {
            const c = (elapsed * 0.65 + r.offset) % 1.0;
            const s = 0.85 + c * 0.45;
            r.mesh.scale.set(s, 1, s);
            r.mesh.material.opacity = 0.22 + (1 - c) * 0.46;
        });

        energyPulses.forEach(ep => {
            const u = (elapsed * ep.speed + ep.offset) % 1.0;
            const easeU = u * u * 0.3 + u * 0.7;
            const pt = ep.curve.getPointAt(easeU);
            ep.mesh.position.copy(pt);
            const fade = Math.sin(u * Math.PI);
            ep.mesh.material.opacity = fade * 0.92;
            ep.mesh.scale.setScalar(0.55 + fade * 0.5);
        });

        floatingParticles.forEach(fp => {
            fp.mesh.position.y = fp.baseY + Math.sin(elapsed * fp.speed + fp.phase) * 0.12;
            fp.mesh.material.opacity = 0.32 + (Math.sin(elapsed * fp.speed + fp.phase) + 1) * 0.18;
        });

        renderer.render(scene, camera);
    }

    function init() {
        heroSection = document.querySelector('.hero-viewport') || document.getElementById('home');
        const canvas = document.getElementById('hero-3d-canvas');
        sceneFrame = document.getElementById('bg-canvas-container');
        if (!heroSection || !canvas || !sceneFrame) return;

        if (typeof THREE === 'undefined') {
            sceneFrame.classList.add('hero-3d-unavailable');
            return;
        }

        isReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        isDocHidden = document.hidden;
        clock = new THREE.Clock();

        const width = sceneFrame.clientWidth || window.innerWidth;
        const height = sceneFrame.clientHeight || 560;

        scene = new THREE.Scene();
        scene.background = new THREE.Color(0xf3f6f8);

        camera = new THREE.OrthographicCamera(-4,4,2.7,-2.7,0.1,60);

        try {
            renderer = new THREE.WebGLRenderer({
                canvas,
                antialias: true,
                powerPreference: 'high-performance',
                alpha: true
            });
            renderer.setClearColor(0xf3f6f8, 1);
            renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = 0.82;
        } catch (err) {
            sceneFrame.classList.add('hero-3d-unavailable');
            return;
        }

        renderer.setSize(width, height);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        scene.environment = createStudioEnvMap(renderer);

        // Controlled lighting so beveled edges & surface contours stay crisp
        scene.add(new THREE.AmbientLight(0xFFFFFF, 0.38));

        const keyLight = new THREE.DirectionalLight(0xFFFFFF, 0.78);
        keyLight.position.set(5, 9, 6);
        scene.add(keyLight);

        const fillLight = new THREE.DirectionalLight(0xDCE4EC, 0.42);
        fillLight.position.set(-6, 5, 4);
        scene.add(fillLight);

        const rimLight = new THREE.DirectionalLight(0xFFD6CC, 0.48);
        rimLight.position.set(0, 4, -6);
        scene.add(rimLight);

        stageGroup = new THREE.Group();
        scene.add(stageGroup);

        networkGroup = new THREE.Group();
        stageGroup.add(networkGroup);

        buildIsometricGrid(networkGroup);
        buildCentralHeart(networkGroup);

        const mainNodes = [
            { type: 'shield', x: -1.65, z: -1.65 },
            { type: 'drop', x: 0.65, z: -2.85 },
            { type: 'pin', x: 1.85, z: -1.65 },
            { type: 'graphTile', x: 2.15, z: 0.10 },
            { type: 'shield', x: 1.65, z: 1.45 },
            { type: 'drop', x: 0.25, z: 2.25 },
            { type: 'pin', x: -1.75, z: 1.30 },
            { type: 'beacon', x: -2.05, z: -0.05 }
        ];

        mainNodes.forEach(spec => {
            let node;
            if (spec.type === 'shield') node = buildShieldNode(spec.x, spec.z);
            else if (spec.type === 'pin') node = buildLocationPinNode(spec.x, spec.z);
            else if (spec.type === 'drop') node = buildDropletNode(spec.x, spec.z);
            else if (spec.type === 'beacon') node = buildBeaconNode(spec.x, spec.z);
            else node = buildGraphNode(spec.x, spec.z, true);

            networkGroup.add(node);
            platformNodes.push(node);
        });

        const floatingMolecule = buildGraphNode(-0.93, -2.65, false);
        networkGroup.add(floatingMolecule);
        platformNodes.push(floatingMolecule);

        const glassCube = buildGlassCubeNode(-0.75, 1.90);
        networkGroup.add(glassCube);
        platformNodes.push(glassCube);

        networkGroup.add(buildRelayDiscNode(-0.95, -1.75));
        networkGroup.add(buildRelayDiscNode(-2.45, 0.70));
        networkGroup.add(buildRelayDiscNode(2.35, 0.90));

        buildNetworkConnections(networkGroup, mainNodes);
        buildFloatingParticles(networkGroup);
        updateResponsiveStage();

        sceneFrame.classList.add('hero-3d-ready');

        heroSection.addEventListener('mousemove', (e) => {
            if (isReducedMotion || mobileLayout.matches || isDragging) return;
            const rect = heroSection.getBoundingClientRect();
            const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
            const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
            targetYaw = BASE_YAW + nx * 0.28;
            targetPitch = Math.max(-0.08, Math.min(0.16, BASE_PITCH + ny * 0.08));
            lastCursorActiveTime = performance.now();
        }, { passive: true });

        sceneFrame.addEventListener('pointerdown', (e) => {
            isDragging = true;
            dragStartX = e.clientX;
            dragStartY = e.clientY;
            dragBaseYaw = targetYaw;
            dragBasePitch = targetPitch;
            lastCursorActiveTime = performance.now();
        });

        window.addEventListener('pointermove', (e) => {
            if (!isDragging) return;
            const dx = e.clientX - dragStartX;
            const dy = e.clientY - dragStartY;
            targetYaw = Math.max(BASE_YAW - 0.45, Math.min(BASE_YAW + 0.45, dragBaseYaw + dx * 0.008));
            targetPitch = Math.max(-0.10, Math.min(0.18, dragBasePitch + dy * 0.005));
            lastCursorActiveTime = performance.now();
        }, { passive: true });

        window.addEventListener('pointerup', () => {
            isDragging = false;
        });

        window.addEventListener('resize', onResize);
        document.addEventListener('visibilitychange', () => {
            isDocHidden = document.hidden;
            if (isDocHidden) stopLoop();
            else startLoop();
        });

        if ('IntersectionObserver' in window) {
            const io = new IntersectionObserver((entries) => {
                isHeroVisible = entries[0].isIntersecting;
                if (isHeroVisible) startLoop();
                else stopLoop();
            }, { threshold: 0.05 });
            io.observe(heroSection);
        }

        if (isReducedMotion) {
            renderer.render(scene, camera);
        } else {
            startLoop();
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
