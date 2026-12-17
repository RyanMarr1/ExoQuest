/**
 * ExoQuest Data-Driven 3D Exoplanet Viewer (Creative Component)
 * Powered by Three.js
 * 
 * Dynamically proceduralizes exoplanet 3D meshes, textures, atmospheres,
 * and relative size comparisons based on astrophysical measurements queried from the database.
 */

class PlanetViewer3D {
    constructor(containerId) {
        this.container = document.getElementById(containerId);
        if (!this.container) return;

        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.planetMesh = null;
        this.cloudsMesh = null;
        this.earthMesh = null;
        this.glowMesh = null;

        this.autoRotate = true;
        this.showEarthScale = false;
        this.currentPlanetData = null;

        // Interaction state
        this.isDragging = false;
        this.previousMousePosition = { x: 0, y: 0 };
        this.rotationSpeed = { x: 0.003, y: 0.003 };

        this.init();
    }

    init() {
        const width = this.container.clientWidth || 340;
        const height = this.container.clientHeight || 240;

        // Scene & Camera
        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
        this.camera.position.set(0, 0, 5.5);

        // Renderer
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.container.appendChild(this.renderer.domElement);

        // Lighting
        const ambientLight = new THREE.AmbientLight(0x334155, 0.8);
        this.scene.add(ambientLight);

        this.dirLight = new THREE.DirectionalLight(0xffffff, 2.2);
        this.dirLight.position.set(5, 3, 5);
        this.scene.add(this.dirLight);

        // Subtler backlight for rim lighting
        const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.4);
        rimLight.position.set(-5, -2, -4);
        this.scene.add(rimLight);

        // Starfield background particles
        this.addStars();

        // Mouse Events for Orbit Dragging and Zooming
        this.setupEvents();

        // Animation Loop
        this.animate = this.animate.bind(this);
        requestAnimationFrame(this.animate);

        // Window resize observer
        window.addEventListener('resize', () => this.onResize());
    }

    addStars() {
        const starsGeometry = new THREE.BufferGeometry();
        const count = 300;
        const positions = new Float32Array(count * 3);

        for (let i = 0; i < count * 3; i += 3) {
            positions[i] = (Math.random() - 0.5) * 50;
            positions[i + 1] = (Math.random() - 0.5) * 50;
            positions[i + 2] = -10 - Math.random() * 30;
        }

        starsGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        const starsMaterial = new THREE.PointsMaterial({
            color: 0x94a3b8,
            size: 0.12,
            transparent: true,
            opacity: 0.6
        });

        const starField = new THREE.Points(starsGeometry, starsMaterial);
        this.scene.add(starField);
    }

    setupEvents() {
        const dom = this.renderer.domElement;

        dom.addEventListener('mousedown', (e) => {
            this.isDragging = true;
            this.previousMousePosition = { x: e.clientX, y: e.clientY };
        });

        window.addEventListener('mouseup', () => {
            this.isDragging = false;
        });

        dom.addEventListener('mousemove', (e) => {
            if (!this.isDragging || !this.planetMesh) return;

            const deltaX = e.clientX - this.previousMousePosition.x;
            const deltaY = e.clientY - this.previousMousePosition.y;

            this.planetMesh.rotation.y += deltaX * 0.008;
            this.planetMesh.rotation.x += deltaY * 0.008;

            if (this.cloudsMesh) {
                this.cloudsMesh.rotation.y += deltaX * 0.009;
                this.cloudsMesh.rotation.x += deltaY * 0.008;
            }

            this.previousMousePosition = { x: e.clientX, y: e.clientY };
        });

        // Wheel Zoom
        dom.addEventListener('wheel', (e) => {
            e.preventDefault();
            this.camera.position.z = Math.max(2.8, Math.min(10.0, this.camera.position.z + e.deltaY * 0.005));
        }, { passive: false });
    }

    onResize() {
        if (!this.container || !this.renderer || !this.camera) return;
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        if (width === 0 || height === 0) return;

        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }

    /**
     * Procedurally generate high-quality planet surface canvas texture
     */
    generateProceduralTexture(type, temp) {
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');

        const w = canvas.width;
        const h = canvas.height;

        if (type === 'terran' || type === 'habitable') {
            // Earth-like / Habitable Ocean World
            ctx.fillStyle = '#0f3a60'; // Deep blue ocean
            ctx.fillRect(0, 0, w, h);

            // Continent generator
            ctx.fillStyle = '#2d6a4f';
            for (let i = 0; i < 28; i++) {
                const cx = Math.random() * w;
                const cy = Math.random() * h;
                const r = 40 + Math.random() * 90;
                ctx.beginPath();
                ctx.ellipse(cx, cy, r * 1.5, r, Math.random() * Math.PI, 0, Math.PI * 2);
                ctx.fill();
            }

            // Mountain / Desert patches
            ctx.fillStyle = '#7f5539';
            for (let i = 0; i < 18; i++) {
                const cx = Math.random() * w;
                const cy = Math.random() * h;
                ctx.beginPath();
                ctx.arc(cx, cy, 25 + Math.random() * 40, 0, Math.PI * 2);
                ctx.fill();
            }

            // Polar ice caps
            const iceGradTop = ctx.createLinearGradient(0, 0, 0, 70);
            iceGradTop.addColorStop(0, '#f8fafc');
            iceGradTop.addColorStop(1, 'rgba(248, 250, 252, 0)');
            ctx.fillStyle = iceGradTop;
            ctx.fillRect(0, 0, w, 70);

            const iceGradBottom = ctx.createLinearGradient(0, h, 0, h - 70);
            iceGradBottom.addColorStop(0, '#f8fafc');
            iceGradBottom.addColorStop(1, 'rgba(248, 250, 252, 0)');
            ctx.fillStyle = iceGradBottom;
            ctx.fillRect(0, h - 70, w, 70);

        } else if (type === 'gas_giant') {
            // Banded Jovian / Saturnian Giant
            const grad = ctx.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0.0, '#3b1c32');
            grad.addColorStop(0.2, '#c27d56');
            grad.addColorStop(0.35, '#e0a96d');
            grad.addColorStop(0.5, '#784d34');
            grad.addColorStop(0.65, '#e0a96d');
            grad.addColorStop(0.8, '#c27d56');
            grad.addColorStop(1.0, '#3b1c32');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, w, h);

            // Storm bands & Great Red Spot
            ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
            for (let y = 30; y < h - 30; y += 15) {
                ctx.fillRect(0, y + (Math.sin(y) * 4), w, 6);
            }

            // Giant Storm vortex
            ctx.fillStyle = '#991b1b';
            ctx.beginPath();
            ctx.ellipse(w * 0.65, h * 0.6, 55, 30, 0, 0, Math.PI * 2);
            ctx.fill();

        } else if (type === 'lava' || (temp && temp > 900)) {
            // Scorched / Magma World
            ctx.fillStyle = '#18181b';
            ctx.fillRect(0, 0, w, h);

            // Glowing magma fractures
            ctx.strokeStyle = '#ef4444';
            ctx.lineWidth = 4;
            ctx.shadowColor = '#f97316';
            ctx.shadowBlur = 15;

            for (let i = 0; i < 40; i++) {
                ctx.beginPath();
                ctx.moveTo(Math.random() * w, Math.random() * h);
                ctx.lineTo(Math.random() * w, Math.random() * h);
                ctx.stroke();
            }

        } else {
            // Rocky Super-Earth / Terran (Craggy, Desert, Terracotta)
            const grad = ctx.createLinearGradient(0, 0, w, h);
            grad.addColorStop(0, '#57534e');
            grad.addColorStop(0.5, '#78716c');
            grad.addColorStop(1, '#44403c');
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, w, h);

            // Craters and ridges
            ctx.fillStyle = '#292524';
            for (let i = 0; i < 45; i++) {
                ctx.beginPath();
                ctx.arc(Math.random() * w, Math.random() * h, 10 + Math.random() * 35, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        return texture;
    }

    generateCloudTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 1024;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');

        ctx.fillStyle = 'rgba(0, 0, 0, 0)';
        ctx.fillRect(0, 0, 1024, 512);

        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        for (let i = 0; i < 60; i++) {
            const x = Math.random() * 1024;
            const y = Math.random() * 512;
            const rx = 40 + Math.random() * 120;
            const ry = 15 + Math.random() * 35;
            ctx.beginPath();
            ctx.ellipse(x, y, rx, ry, Math.random() * 0.2, 0, Math.PI * 2);
            ctx.fill();
        }

        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = THREE.RepeatWrapping;
        return texture;
    }

    /**
     * Update the 3D model with fresh astrophysical data from selected planet
     */
    updatePlanet(planet) {
        this.currentPlanetData = planet;
        if (!this.scene) return;

        // Clean up prior planet meshes
        if (this.planetMesh) {
            this.scene.remove(this.planetMesh);
            if (this.planetMesh.geometry) this.planetMesh.geometry.dispose();
            if (this.planetMesh.material) this.planetMesh.material.dispose();
        }
        if (this.cloudsMesh) {
            this.scene.remove(this.cloudsMesh);
            if (this.cloudsMesh.geometry) this.cloudsMesh.geometry.dispose();
            if (this.cloudsMesh.material) this.cloudsMesh.material.dispose();
            this.cloudsMesh = null;
        }
        if (this.earthMesh) {
            this.scene.remove(this.earthMesh);
            this.earthMesh = null;
        }

        // Determine planet type and dimensions
        const radiusEarth = planet.radius ? parseFloat(planet.radius) : 1.0;
        const isHab = planet.is_habitable || (planet.earth_similarity_index && planet.earth_similarity_index >= 0.7);
        const temp = planet.eq_temp || (planet.stellar_temperature ? planet.stellar_temperature * 0.1 : 300);

        let type = 'rocky';
        if (isHab) {
            type = 'habitable';
        } else if (radiusEarth > 4.0) {
            type = 'gas_giant';
        } else if (temp > 800) {
            type = 'lava';
        } else if (radiusEarth <= 1.5) {
            type = 'rocky';
        }

        // Visual radius in 3D unit space
        // When not in earth comparison mode, normalize between 1.2 and 1.8 for nice focal framing
        let visualRadius = 1.45;
        if (this.showEarthScale) {
            // Relative scale clamp
            visualRadius = Math.max(0.4, Math.min(2.5, radiusEarth * 0.9));
        }

        // Create exoplanet sphere
        const geometry = new THREE.SphereGeometry(visualRadius, 48, 48);
        const texture = this.generateProceduralTexture(type, temp);

        const material = new THREE.MeshStandardMaterial({
            map: texture,
            roughness: type === 'habitable' ? 0.4 : 0.8,
            metalness: 0.1,
        });

        this.planetMesh = new THREE.Mesh(geometry, material);
        this.planetMesh.position.set(this.showEarthScale ? 0.7 : 0, 0, 0);
        this.scene.add(this.planetMesh);

        // Add cloud layer for habitable worlds
        if (type === 'habitable') {
            const cloudGeo = new THREE.SphereGeometry(visualRadius * 1.025, 48, 48);
            const cloudMat = new THREE.MeshStandardMaterial({
                map: this.generateCloudTexture(),
                transparent: true,
                opacity: 0.55,
                blending: THREE.NormalBlending
            });
            this.cloudsMesh = new THREE.Mesh(cloudGeo, cloudMat);
            this.cloudsMesh.position.copy(this.planetMesh.position);
            this.scene.add(this.cloudsMesh);
        }

        // Optional Earth Comparison sphere
        if (this.showEarthScale) {
            const earthGeo = new THREE.SphereGeometry(0.9, 36, 36);
            const earthTexture = this.generateProceduralTexture('terran', 288);
            const earthMat = new THREE.MeshStandardMaterial({
                map: earthTexture,
                roughness: 0.5,
                metalness: 0.1
            });
            this.earthMesh = new THREE.Mesh(earthGeo, earthMat);
            this.earthMesh.position.set(-1.8, 0, 0);
            this.scene.add(this.earthMesh);
        }
    }

    toggleAutoRotate() {
        this.autoRotate = !this.autoRotate;
        return this.autoRotate;
    }

    toggleEarthScale() {
        this.showEarthScale = !this.showEarthScale;
        if (this.currentPlanetData) {
            this.updatePlanet(this.currentPlanetData);
        }
        return this.showEarthScale;
    }

    resetView() {
        this.camera.position.set(0, 0, 5.5);
        if (this.planetMesh) {
            this.planetMesh.rotation.set(0, 0, 0);
        }
        if (this.cloudsMesh) {
            this.cloudsMesh.rotation.set(0, 0, 0);
        }
    }

    animate() {
        requestAnimationFrame(this.animate);

        if (this.autoRotate && this.planetMesh && !this.isDragging) {
            this.planetMesh.rotation.y += 0.0035;
            if (this.cloudsMesh) {
                this.cloudsMesh.rotation.y += 0.0048;
            }
            if (this.earthMesh) {
                this.earthMesh.rotation.y += 0.003;
            }
        }

        this.renderer.render(this.scene, this.camera);
    }
}

// Global viewer instance placeholder
window.planetViewer3D = null;
