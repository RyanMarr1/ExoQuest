/**
 * ExoQuest Front-End Controller
 * Connects UI Mockup to Flask REST Endpoints and GCP Cloud SQL Database
 */

document.addEventListener('DOMContentLoaded', () => {
    // Application State
    const state = {
        query: '',
        filters: {
            habitable: false,
            rocky: false,
            near: false,
            short_period: false,
            earth_sized: false
        },
        advanced: {
            minRadius: null,
            maxRadius: null,
            minPeriod: null,
            maxPeriod: null,
            minTemp: null,
            maxTemp: null,
            minEqTemp: null,
            maxEqTemp: null,
            maxDistance: null,
            facility: ''
        },
        sortBy: 'h_score',
        page: 1,
        limit: 12,
        total: 0,
        totalPages: 1,
        selectedPlanetId: null,
        currentPlanets: [],
        compareIds: []
    };

    // DOM Elements
    const searchInput = document.getElementById('searchInput');
    const searchBtn = document.getElementById('searchBtn');
    const navQuickSearch = document.getElementById('navQuickSearch');
    const cardsGrid = document.getElementById('cardsGrid');
    const visibleCount = document.getElementById('visibleCount');
    const totalCount = document.getElementById('totalCount');
    const activeFilterChips = document.getElementById('activeFilterChips');
    const resetFiltersBtn = document.getElementById('resetFiltersBtn');
    const toggleAdvancedBtn = document.getElementById('toggleAdvancedBtn');
    const advancedPanel = document.getElementById('advancedPanel');
    const facilitySelect = document.getElementById('facilitySelect');
    const applyAdvBtn = document.getElementById('applyAdvBtn');
    const clearAdvBtn = document.getElementById('clearAdvBtn');
    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');
    const pageIndicators = document.getElementById('pageIndicators');
    const paginationBar = document.getElementById('paginationBar');

    // Sidebar Detail Elements
    const dtPlanetName = document.getElementById('dtPlanetName');
    const dtStarSystem = document.getElementById('dtStarSystem');
    const dtBadges = document.getElementById('dtBadges');
    const dtEsiScore = document.getElementById('dtEsiScore');
    const dtEsiFill = document.getElementById('dtEsiFill');
    const dtEsiCaption = document.getElementById('dtEsiCaption');
    const dtMass = document.getElementById('dtMass');
    const dtRadius = document.getElementById('dtRadius');
    const dtPeriod = document.getElementById('dtPeriod');
    const dtDistance = document.getElementById('dtDistance');
    const dtEqTemp = document.getElementById('dtEqTemp');
    const dtFacility = document.getElementById('dtFacility');
    const dtStarType = document.getElementById('dtStarType');
    const dtStarTemp = document.getElementById('dtStarTemp');
    const dtBookmarkCount = document.getElementById('dtBookmarkCount');
    const dtHzRange = document.getElementById('dtHzRange');
    const addToMissionBtn = document.getElementById('addToMissionBtn');
    const addToCompareBtn = document.getElementById('addToCompareBtn');
    const detailSidebar = document.getElementById('detailSidebar');

    // Stats Elements
    const heroWorldCount = document.getElementById('heroWorldCount');
    const statTotalPlanets = document.getElementById('statTotalPlanets');
    const statHabitable = document.getElementById('statHabitable');
    const statRocky = document.getElementById('statRocky');
    const statNearest = document.getElementById('statNearest');

    // 3D Viewer Elements
    const toggleRotateBtn = document.getElementById('toggleRotateBtn');
    const toggleEarthScaleBtn = document.getElementById('toggleEarthScaleBtn');
    const resetCameraBtn = document.getElementById('resetCameraBtn');

    // Modal Elements
    const missionModal = document.getElementById('missionModal');
    const modalPlanetName = document.getElementById('modalPlanetName');
    const closeModalBtn = document.getElementById('closeModalBtn');
    const cancelModalBtn = document.getElementById('cancelModalBtn');
    const saveLogBtn = document.getElementById('saveLogBtn');
    const missionNotes = document.getElementById('missionNotes');
    const missionLogSelect = document.getElementById('missionLogSelect');
    const newLogTitle = document.getElementById('newLogTitle');

    // Sign In Elements
    const userBadge = document.getElementById('userBadge');
    const userAvatar = document.getElementById('userAvatar');
    const userHandle = document.getElementById('userHandle');
    const loginModal = document.getElementById('loginModal');
    const loginUsername = document.getElementById('loginUsername');
    const loginSubmitBtn = document.getElementById('loginSubmitBtn');
    const closeLoginBtn = document.getElementById('closeLoginBtn');
    const cancelLoginBtn = document.getElementById('cancelLoginBtn');

    // View Elements
    const catalogView = document.getElementById('catalogView');
    const missionLogView = document.getElementById('missionLogView');
    const compareView = document.getElementById('compareView');
    const learnView = document.getElementById('learnView');
    const compareContent = document.getElementById('compareContent');

    // Mission Log View Elements
    const logTitleInput = document.getElementById('logTitleInput');
    const logDescInput = document.getElementById('logDescInput');
    const createLogBtn = document.getElementById('createLogBtn');
    const logList = document.getElementById('logList');
    const logDetail = document.getElementById('logDetail');
    const recoGrid = document.getElementById('recoGrid');

    // Initialize 3D Viewer
    try {
        window.planetViewer3D = new PlanetViewer3D('planet3dCanvasContainer');
    } catch (e) {
        console.error('Error initializing 3D Viewer:', e);
    }

    // 1. Fetch Discovery Catalog Stats
    async function loadCatalogStats() {
        try {
            const res = await fetch('/api/stats');
            const data = await res.json();
            if (data.status === 'success' && data.stats) {
                const s = data.stats;
                if (heroWorldCount) heroWorldCount.textContent = s.total_planets.toLocaleString() + '+';
                if (statTotalPlanets) statTotalPlanets.textContent = s.total_planets.toLocaleString();
                if (statHabitable) statHabitable.textContent = s.habitable_planets.toLocaleString();
                if (statRocky) statRocky.textContent = s.rocky_planets.toLocaleString();
                if (statNearest) statNearest.textContent = s.nearest_world;
            }
        } catch (err) {
            console.error('Failed to load catalog stats:', err);
        }
    }

    // 2. Fetch Discovery Facilities for Filter Dropdown
    async function loadFacilities() {
        try {
            const res = await fetch('/api/facilities');
            const data = await res.json();
            if (data.status === 'success' && data.facilities) {
                data.facilities.forEach(fac => {
                    const opt = document.createElement('option');
                    opt.value = fac;
                    opt.textContent = fac;
                    facilitySelect.appendChild(opt);
                });
            }
        } catch (err) {
            console.error('Failed to load facilities:', err);
        }
    }

    // 3. Search & Fetch Planets from Backend
    async function fetchPlanets() {
        cardsGrid.innerHTML = `
            <div class="loading-state">
                <div class="spinner"></div>
                <p>Retrieving exoplanets from database...</p>
            </div>
        `;

        const params = new URLSearchParams();
        if (state.query) params.append('q', state.query);
        if (state.filters.habitable) params.append('habitable_only', '1');
        if (state.filters.rocky) params.append('rocky_only', '1');
        if (state.filters.near) params.append('near_only', '1');
        if (state.filters.short_period) params.append('short_period', '1');
        if (state.filters.earth_sized) params.append('earth_sized', '1');

        if (state.advanced.minRadius !== null) params.append('min_radius', state.advanced.minRadius);
        if (state.advanced.maxRadius !== null) params.append('max_radius', state.advanced.maxRadius);
        if (state.advanced.minPeriod !== null) params.append('min_period', state.advanced.minPeriod);
        if (state.advanced.maxPeriod !== null) params.append('max_period', state.advanced.maxPeriod);
        if (state.advanced.minTemp !== null) params.append('min_temp', state.advanced.minTemp);
        if (state.advanced.maxTemp !== null) params.append('max_temp', state.advanced.maxTemp);
        if (state.advanced.minEqTemp !== null) params.append('min_eq_temp', state.advanced.minEqTemp);
        if (state.advanced.maxEqTemp !== null) params.append('max_eq_temp', state.advanced.maxEqTemp);
        if (state.advanced.maxDistance !== null) params.append('max_distance', state.advanced.maxDistance);
        if (state.advanced.facility) params.append('facility', state.advanced.facility);

        params.append('sort_by', state.sortBy);
        params.append('page', state.page);
        params.append('limit', state.limit);

        try {
            const res = await fetch(`/api/planets?${params.toString()}`);
            const data = await res.json();

            if (data.status === 'success') {
                state.currentPlanets = data.planets || [];
                state.total = data.total;
                state.totalPages = data.total_pages;

                // Client-side filter for distance if near (<200 ly) requested
                if (state.filters.near) {
                    state.currentPlanets = state.currentPlanets.filter(p => p.distance_ly && p.distance_ly <= 200);
                }

                // Client-side sort for distance if chosen
                if (state.sortBy === 'distance') {
                    state.currentPlanets.sort((a, b) => {
                        const da = a.distance_ly !== null ? a.distance_ly : 999999;
                        const db = b.distance_ly !== null ? b.distance_ly : 999999;
                        return da - db;
                    });
                }

                renderCards(state.currentPlanets);
                updateControlsMeta();
                renderPagination();

                // Select first planet if nothing selected or current selection missing
                if (state.currentPlanets.length > 0) {
                    const match = state.currentPlanets.find(p => p.planet_id === state.selectedPlanetId);
                    selectPlanet(match || state.currentPlanets[0]);
                } else {
                    renderEmptyState();
                }
            } else {
                renderErrorState(data.message);
            }
        } catch (err) {
            renderErrorState(err.message);
        }
    }

    // 4. Render Planet Cards matching UI Mockup
    function renderCards(planets) {
        if (!planets || planets.length === 0) {
            renderEmptyState();
            return;
        }

        cardsGrid.innerHTML = '';

        planets.forEach(p => {
            const card = document.createElement('div');
            card.className = `planet-card ${p.planet_id === state.selectedPlanetId ? 'selected' : ''}`;
            card.dataset.id = p.planet_id;

            // Badges
            let badgesHtml = '';
            if (p.is_habitable) {
                badgesHtml += `<span class="badge badge-hz">HZ +</span>`;
            }
            if (p.radius && p.radius <= 1.75) {
                badgesHtml += `<span class="badge badge-rocky">Rocky</span>`;
            } else if (p.radius && p.radius > 4.0) {
                badgesHtml += `<span class="badge badge-giant">Gas Giant</span>`;
            }

            // Visual Sphere Color & Radius
            const radiusDisplay = p.radius ? `${p.radius.toFixed(2)} R⊕` : 'N/A';
            const periodDisplay = p.orbital_period ? `${p.orbital_period < 1000 ? p.orbital_period.toFixed(1) : Math.round(p.orbital_period)} d` : 'N/A';
            const distDisplay = p.distance_ly ? `${Math.round(p.distance_ly)} ly` : (p.stellar_temperature ? `${Math.round(p.stellar_temperature)} K` : '—');
            const esiDisplay = p.earth_similarity_index ? `${Math.round(p.earth_similarity_index * 100)}%` : '—';

            // Planetary visual preview styling
            let sphereGradient = 'linear-gradient(135deg, #64748b, #334155)';
            if (p.is_habitable) {
                sphereGradient = 'radial-gradient(circle at 35% 35%, #34d399 0%, #0369a1 60%, #082f49 100%)';
            } else if (p.radius && p.radius > 4.0) {
                sphereGradient = 'radial-gradient(circle at 30% 30%, #fcd34d 0%, #d97706 40%, #78350f 100%)';
            } else if (p.radius && p.radius <= 1.75) {
                sphereGradient = 'radial-gradient(circle at 35% 35%, #cbd5e1 0%, #78716c 60%, #292524 100%)';
            }

            // Visual scale clamp for card circle preview
            const pixelSize = Math.max(28, Math.min(54, (p.radius || 1.0) * 22));

            card.innerHTML = `
                <div>
                    <div class="card-header">
                        <div>
                            <h3 class="card-title">${escapeHtml(p.planet_name)}</h3>
                            <p class="card-subtitle">${escapeHtml(p.star_name)} System</p>
                        </div>
                        <div class="card-badges">
                            ${badgesHtml}
                        </div>
                    </div>

                    <div class="card-visual">
                        <div class="planet-sphere-preview" style="width: ${pixelSize}px; height: ${pixelSize}px; background: ${sphereGradient};"></div>
                        <span class="earth-scale-hint">Size: ${radiusDisplay}</span>
                    </div>
                </div>

                <div class="card-metrics">
                    <div class="metric-item">
                        <span class="metric-val">${radiusDisplay}</span>
                        <span class="metric-lbl">Radius</span>
                    </div>
                    <div class="metric-item">
                        <span class="metric-val">${periodDisplay}</span>
                        <span class="metric-lbl">Year</span>
                    </div>
                    <div class="metric-item">
                        <span class="metric-val">${distDisplay}</span>
                        <span class="metric-lbl">${p.distance_ly ? 'Distance' : 'Star T'}</span>
                    </div>
                    <div class="metric-item">
                        <span class="metric-val" style="color: ${p.is_habitable ? 'var(--accent-emerald)' : 'inherit'};">${esiDisplay}</span>
                        <span class="metric-lbl">ESI</span>
                    </div>
                </div>
            `;

            card.addEventListener('click', () => {
                selectPlanet(p);
            });

            cardsGrid.appendChild(card);
        });
    }

    // 5. Select Planet and Populate Detail Sidebar + 3D Model
    function selectPlanet(planet) {
        if (!planet) return;
        state.selectedPlanetId = planet.planet_id;

        // Update card selected borders
        document.querySelectorAll('.planet-card').forEach(c => {
            c.classList.toggle('selected', parseInt(c.dataset.id) === planet.planet_id);
        });

        // Fill detail fields
        dtPlanetName.textContent = planet.planet_name;
        dtStarSystem.textContent = `${planet.star_name} System`;

        // Badges
        dtBadges.innerHTML = '';
        if (planet.is_habitable) {
            const b = document.createElement('span');
            b.className = 'hz-badge';
            b.textContent = 'Habitable Zone';
            dtBadges.appendChild(b);
        }
        if (planet.category) {
            const b = document.createElement('span');
            b.className = 'type-badge';
            b.textContent = planet.category;
            dtBadges.appendChild(b);
        }

        // Habitability Score
        if (planet.earth_similarity_index) {
            const score = Math.round(planet.earth_similarity_index * 100);
            dtEsiScore.textContent = `${score} / 100`;
            dtEsiFill.style.width = `${score}%`;
            dtEsiCaption.textContent = score >= 70 ? 'High probability for liquid surface water & temperate climate' : 'Moderate biological potential';
        } else {
            dtEsiScore.textContent = 'N/A';
            dtEsiFill.style.width = '0%';
            dtEsiCaption.textContent = 'Astrobiological metric not modeled';
        }

        // Stats Table
        dtMass.textContent = planet.mass ? `${planet.mass.toFixed(2)} M⊕` : 'Unknown';
        dtRadius.textContent = planet.radius ? `${planet.radius.toFixed(2)} R⊕` : 'Unknown';
        dtPeriod.textContent = planet.orbital_period ? `${planet.orbital_period.toFixed(1)} days` : 'Unknown';
        dtDistance.textContent = planet.distance_ly ? `${planet.distance_ly} light years` : 'Archival estimate';
        dtEqTemp.textContent = planet.eq_temp ? `${Math.round(planet.eq_temp)} K` : (planet.stellar_temperature ? `~${Math.round(planet.stellar_temperature * 0.1)} K` : 'Unrecorded');
        dtFacility.textContent = planet.discovery_facility || 'Unknown Facility';
        dtStarType.textContent = planet.stellar_type || 'Unknown';
        dtStarTemp.textContent = planet.stellar_temperature ? `${Math.round(planet.stellar_temperature).toLocaleString()} K` : 'Unknown';
        dtBookmarkCount.textContent = (planet.bookmark_count !== undefined) ? `${planet.bookmark_count} saves` : 'Bookmarked by community';
        dtHzRange.textContent = hzText(planet);

        // Update 3D Canvas
        if (window.planetViewer3D) {
            window.planetViewer3D.updatePlanet(planet);
        }
    }

    // 6. Meta info update (Showing X of Y, active filters)
    function updateControlsMeta() {
        const visible = state.currentPlanets.length;
        visibleCount.textContent = visible;
        totalCount.textContent = state.total.toLocaleString();

        // Render active filter chips
        activeFilterChips.innerHTML = '';
        let hasActiveFilters = false;

        const addChip = (text, onRemove) => {
            hasActiveFilters = true;
            const chip = document.createElement('span');
            chip.style.cssText = 'background: rgba(56,189,248,0.1); border: 1px solid rgba(56,189,248,0.3); color: #7dd3fc; font-size: 0.75rem; padding: 0.2rem 0.5rem; border-radius: 9999px; display: inline-flex; align-items: center; gap: 0.3rem; margin-left: 0.5rem;';
            chip.innerHTML = `${escapeHtml(text)} <span style="cursor:pointer; font-weight:bold;">&times;</span>`;
            chip.querySelector('span').addEventListener('click', onRemove);
            activeFilterChips.appendChild(chip);
        };

        if (state.query) {
            addChip(`"${state.query}"`, () => {
                state.query = '';
                searchInput.value = '';
                navQuickSearch.value = '';
                state.page = 1;
                fetchPlanets();
            });
        }
        if (state.filters.habitable) {
            addChip('Habitable Zone', () => {
                state.filters.habitable = false;
                syncPillStyles();
                state.page = 1;
                fetchPlanets();
            });
        }
        if (state.filters.rocky) {
            addChip('Rocky', () => {
                state.filters.rocky = false;
                syncPillStyles();
                state.page = 1;
                fetchPlanets();
            });
        }
        if (state.filters.near) {
            addChip('< 200 ly', () => {
                state.filters.near = false;
                syncPillStyles();
                state.page = 1;
                fetchPlanets();
            });
        }
        if (state.filters.short_period) {
            addChip('Year < 30d', () => {
                state.filters.short_period = false;
                syncPillStyles();
                state.page = 1;
                fetchPlanets();
            });
        }
        if (state.filters.earth_sized) {
            addChip('Earth-sized', () => {
                state.filters.earth_sized = false;
                syncPillStyles();
                state.page = 1;
                fetchPlanets();
            });
        }
        if (state.advanced.facility) {
            addChip(`Facility: ${state.advanced.facility}`, () => {
                state.advanced.facility = '';
                facilitySelect.value = '';
                state.page = 1;
                fetchPlanets();
            });
        }

        resetFiltersBtn.style.display = hasActiveFilters ? 'inline-block' : 'none';
    }

    // 7. Pagination Controls
    function renderPagination() {
        if (state.totalPages <= 1) {
            paginationBar.style.display = 'none';
            return;
        }

        paginationBar.style.display = 'flex';
        prevPageBtn.disabled = state.page <= 1;
        nextPageBtn.disabled = state.page >= state.totalPages;

        pageIndicators.innerHTML = '';
        const maxButtons = 5;
        let startPage = Math.max(1, state.page - Math.floor(maxButtons / 2));
        let endPage = Math.min(state.totalPages, startPage + maxButtons - 1);
        if (endPage - startPage < maxButtons - 1) {
            startPage = Math.max(1, endPage - maxButtons + 1);
        }

        for (let p = startPage; p <= endPage; p++) {
            const btn = document.createElement('button');
            btn.className = `page-num ${p === state.page ? 'active' : ''}`;
            btn.textContent = p;
            btn.addEventListener('click', () => {
                state.page = p;
                fetchPlanets();
                window.scrollTo({ top: 380, behavior: 'smooth' });
            });
            pageIndicators.appendChild(btn);
        }
    }

    prevPageBtn.addEventListener('click', () => {
        if (state.page > 1) {
            state.page--;
            fetchPlanets();
            window.scrollTo({ top: 380, behavior: 'smooth' });
        }
    });

    nextPageBtn.addEventListener('click', () => {
        if (state.page < state.totalPages) {
            state.page++;
            fetchPlanets();
            window.scrollTo({ top: 380, behavior: 'smooth' });
        }
    });

    // 8. Event Listeners for Filters & Search
    function performSearch() {
        state.query = searchInput.value.trim();
        state.page = 1;
        fetchPlanets();
    }

    searchBtn.addEventListener('click', performSearch);
    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') performSearch();
    });

    navQuickSearch.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            searchInput.value = navQuickSearch.value.trim();
            performSearch();
            window.scrollTo({ top: 300, behavior: 'smooth' });
        }
    });

    // Filter pills
    document.querySelectorAll('.filter-pill[data-filter]').forEach(pill => {
        pill.addEventListener('click', () => {
            const filterKey = pill.dataset.filter;
            state.filters[filterKey] = !state.filters[filterKey];
            pill.classList.toggle('active', state.filters[filterKey]);
            state.page = 1;
            fetchPlanets();
        });
    });

    function syncPillStyles() {
        document.querySelectorAll('.filter-pill[data-filter]').forEach(pill => {
            const filterKey = pill.dataset.filter;
            pill.classList.toggle('active', Boolean(state.filters[filterKey]));
        });
    }

    // Toggle Advanced Panel
    toggleAdvancedBtn.addEventListener('click', () => {
        const isHidden = advancedPanel.style.display === 'none' || !advancedPanel.style.display;
        advancedPanel.style.display = isHidden ? 'block' : 'none';
        toggleAdvancedBtn.classList.toggle('toggle-open', isHidden);
    });

    // Apply Advanced Filters
    applyAdvBtn.addEventListener('click', () => {
        state.advanced.minRadius = document.getElementById('minRadius').value ? parseFloat(document.getElementById('minRadius').value) : null;
        state.advanced.maxRadius = document.getElementById('maxRadius').value ? parseFloat(document.getElementById('maxRadius').value) : null;
        state.advanced.minPeriod = document.getElementById('minPeriod').value ? parseFloat(document.getElementById('minPeriod').value) : null;
        state.advanced.maxPeriod = document.getElementById('maxPeriod').value ? parseFloat(document.getElementById('maxPeriod').value) : null;
        state.advanced.minTemp = document.getElementById('minTemp').value ? parseFloat(document.getElementById('minTemp').value) : null;
        state.advanced.maxTemp = document.getElementById('maxTemp').value ? parseFloat(document.getElementById('maxTemp').value) : null;
        state.advanced.minEqTemp = document.getElementById('minEqTemp').value ? parseFloat(document.getElementById('minEqTemp').value) : null;
        state.advanced.maxEqTemp = document.getElementById('maxEqTemp').value ? parseFloat(document.getElementById('maxEqTemp').value) : null;
        state.advanced.maxDistance = document.getElementById('maxDistance').value ? parseFloat(document.getElementById('maxDistance').value) : null;
        state.advanced.facility = facilitySelect.value;
        state.page = 1;
        fetchPlanets();
    });

    // Clear Advanced Filters
    clearAdvBtn.addEventListener('click', () => {
        document.getElementById('minRadius').value = '';
        document.getElementById('maxRadius').value = '';
        document.getElementById('minPeriod').value = '';
        document.getElementById('maxPeriod').value = '';
        document.getElementById('minTemp').value = '';
        document.getElementById('maxTemp').value = '';
        document.getElementById('minEqTemp').value = '';
        document.getElementById('maxEqTemp').value = '';
        document.getElementById('maxDistance').value = '';
        facilitySelect.value = '';
        state.advanced = {
            minRadius: null, maxRadius: null, minPeriod: null, maxPeriod: null, minTemp: null, maxTemp: null,
            minEqTemp: null, maxEqTemp: null, maxDistance: null, facility: ''
        };
        state.page = 1;
        fetchPlanets();
    });

    // Reset All Filters
    resetFiltersBtn.addEventListener('click', () => {
        state.query = '';
        searchInput.value = '';
        navQuickSearch.value = '';
        Object.keys(state.filters).forEach(k => state.filters[k] = false);
        state.advanced = {
            minRadius: null, maxRadius: null, minPeriod: null, maxPeriod: null, minTemp: null, maxTemp: null,
            minEqTemp: null, maxEqTemp: null, maxDistance: null, facility: ''
        };
        document.getElementById('minRadius').value = '';
        document.getElementById('maxRadius').value = '';
        document.getElementById('minPeriod').value = '';
        document.getElementById('maxPeriod').value = '';
        document.getElementById('minTemp').value = '';
        document.getElementById('maxTemp').value = '';
        document.getElementById('minEqTemp').value = '';
        document.getElementById('maxEqTemp').value = '';
        document.getElementById('maxDistance').value = '';
        facilitySelect.value = '';
        syncPillStyles();
        state.page = 1;
        fetchPlanets();
    });

    // Sort buttons
    document.querySelectorAll('.sort-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.sort-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.sortBy = btn.dataset.sort;
            state.page = 1;
            fetchPlanets();
        });
    });

    // 3D Viewer Controls
    toggleRotateBtn.addEventListener('click', () => {
        if (window.planetViewer3D) {
            const rotating = window.planetViewer3D.toggleAutoRotate();
            toggleRotateBtn.textContent = rotating ? '⟳ Auto-Rotate' : '⏸ Paused';
        }
    });

    toggleEarthScaleBtn.addEventListener('click', () => {
        if (window.planetViewer3D) {
            const enabled = window.planetViewer3D.toggleEarthScale();
            toggleEarthScaleBtn.classList.toggle('btn-active', enabled);
            showToast(enabled ? 'Displaying Earth beside exoplanet for size comparison.' : 'Reset size comparison mode.');
        }
    });

    resetCameraBtn.addEventListener('click', () => {
        if (window.planetViewer3D) {
            window.planetViewer3D.resetView();
        }
    });

    // 9. Sign In & Sign Up
    const authModalTitle = document.getElementById('authModalTitle');
    const authModalSubtitle = document.getElementById('authModalSubtitle');
    const authTabLogin = document.getElementById('authTabLogin');
    const authTabSignup = document.getElementById('authTabSignup');
    const loginUsernameLabel = document.getElementById('loginUsernameLabel');
    const signupEmailGroup = document.getElementById('signupEmailGroup');
    const signupEmail = document.getElementById('signupEmail');
    const loginPassword = document.getElementById('loginPassword');
    const signupConfirmGroup = document.getElementById('signupConfirmGroup');
    const signupConfirmPassword = document.getElementById('signupConfirmPassword');
    const authErrorMsg = document.getElementById('authErrorMsg');

    let authMode = 'login'; // 'login' | 'signup'

    function getUser() {
        try {
            return JSON.parse(localStorage.getItem('exoquest_user'));
        } catch (e) {
            return null;
        }
    }

    function setUser(user) {
        if (user) {
            localStorage.setItem('exoquest_user', JSON.stringify(user));
        } else {
            localStorage.removeItem('exoquest_user');
        }
        renderUserBadge();
    }

    function renderUserBadge() {
        const user = getUser();
        if (user) {
            userAvatar.textContent = user.username.charAt(0).toUpperCase();
            userHandle.textContent = user.username;
            userBadge.title = `Signed in as ${user.username} (click to sign out)`;
        } else {
            userAvatar.textContent = '?';
            userHandle.textContent = 'Sign in';
            userBadge.title = 'Sign in or create an account';
        }
    }

    function setAuthMode(mode) {
        authMode = mode;
        authErrorMsg.style.display = 'none';
        authErrorMsg.textContent = '';

        const isSignup = mode === 'signup';
        authTabLogin.className = isSignup ? 'btn-outline' : 'btn-solid';
        authTabSignup.className = isSignup ? 'btn-solid' : 'btn-outline';

        authModalTitle.textContent = isSignup ? 'Create Account' : 'Sign in';
        authModalSubtitle.textContent = isSignup
            ? 'Create an ExoQuest account to curate Mission Logs.'
            : 'Sign in to manage your ExoQuest Mission Logs.';
        loginUsernameLabel.textContent = isSignup ? 'Username' : 'Username or Email';
        loginUsername.placeholder = isSignup ? 'Choose a username (3–32 chars)' : 'e.g. space_explorer_1';
        loginPassword.autocomplete = isSignup ? 'new-password' : 'current-password';
        loginPassword.placeholder = isSignup ? 'At least 6 characters' : 'Enter password';
        loginSubmitBtn.textContent = isSignup ? 'Create Account' : 'Sign in';

        signupEmailGroup.style.display = isSignup ? 'block' : 'none';
        signupConfirmGroup.style.display = isSignup ? 'block' : 'none';
    }

    function showAuthError(msg) {
        authErrorMsg.textContent = msg;
        authErrorMsg.style.display = 'block';
    }

    // function to run once the user signs in (e.g. reopen the add-to-log modal)
    let afterLogin = null;

    function openLogin(callback, mode = 'login') {
        afterLogin = callback || null;
        loginUsername.value = '';
        signupEmail.value = '';
        loginPassword.value = '';
        signupConfirmPassword.value = '';
        setAuthMode(mode);
        loginModal.style.display = 'flex';
        loginUsername.focus();
    }

    const hideLogin = () => { loginModal.style.display = 'none'; };

    // Returns the signed-in user, or opens the sign-in modal and returns null
    function requireUser(callback) {
        const user = getUser();
        if (!user) {
            openLogin(callback);
            return null;
        }
        return user;
    }

    async function submitAuth() {
        authErrorMsg.style.display = 'none';
        const username = loginUsername.value.trim();
        const password = loginPassword.value;

        if (!username) {
            showAuthError(authMode === 'signup' ? 'Please choose a username.' : 'Please enter your username or email.');
            return;
        }
        if (!password) {
            showAuthError('Please enter a password.');
            return;
        }

        let endpoint = '/api/login';
        let payload = { username, password };

        if (authMode === 'signup') {
            const email = signupEmail.value.trim();
            const confirmPw = signupConfirmPassword.value;
            if (!email) {
                showAuthError('Please enter your email address.');
                return;
            }
            if (password.length < 6) {
                showAuthError('Password must be at least 6 characters.');
                return;
            }
            if (password !== confirmPw) {
                showAuthError('Passwords do not match.');
                return;
            }
            endpoint = '/api/signup';
            payload = { username, email, password };
        }

        loginSubmitBtn.disabled = true;
        try {
            const data = await sendJson('POST', endpoint, payload);
            if (data.status === 'success') {
                setUser(data.user);
                hideLogin();
                showToast(authMode === 'signup'
                    ? `Account created! Welcome, ${data.user.username}!`
                    : `Welcome back, ${data.user.username}!`
                );
                const callback = afterLogin;
                afterLogin = null;
                if (callback) {
                    callback();
                } else if (currentView === 'mission-log') {
                    loadMissionLogView();
                }
            } else {
                showAuthError(data.message || 'Authentication failed.');
            }
        } catch (err) {
            showAuthError('Request failed: ' + err.message);
        } finally {
            loginSubmitBtn.disabled = false;
        }
    }

    authTabLogin.addEventListener('click', () => setAuthMode('login'));
    authTabSignup.addEventListener('click', () => setAuthMode('signup'));
    loginSubmitBtn.addEventListener('click', submitAuth);
    [loginUsername, signupEmail, loginPassword, signupConfirmPassword].forEach(el => {
        el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') submitAuth();
        });
    });
    closeLoginBtn.addEventListener('click', hideLogin);
    cancelLoginBtn.addEventListener('click', hideLogin);

    userBadge.addEventListener('click', () => {
        const user = getUser();
        if (!user) {
            openLogin();
            return;
        }
        if (confirm(`Sign out of ${user.username}?`)) {
            setUser(null);
            currentLogId = null;
            showToast('Signed out.');
            if (currentView === 'mission-log') loadMissionLogView();
        }
    });

    // Helper: send a JSON body and return the parsed JSON response
    async function sendJson(method, url, body) {
        const res = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        return res.json();
    }

    // 10. Views (Catalog / Compare / Mission Log / Learn)
    let currentView = 'catalog';
    const views = {
        'catalog': catalogView,
        'compare': compareView,
        'mission-log': missionLogView,
        'learn': learnView
    };

    function showView(name) {
        if (!views[name]) name = 'catalog';
        currentView = name;
        Object.keys(views).forEach(key => {
            views[key].style.display = key === name ? 'block' : 'none';
        });
        document.querySelectorAll('.nav-link[data-view]').forEach(link => {
            link.classList.toggle('active', link.dataset.view === name);
        });
        history.replaceState(null, '', '#' + name);
        window.scrollTo({ top: 0 });

        // the 3D canvas has no size while hidden, so resize it when the catalog comes back
        if (name === 'catalog' && window.planetViewer3D) window.planetViewer3D.onResize();
        if (name === 'mission-log') loadMissionLogView();
        if (name === 'compare') renderCompare();
    }

    document.querySelectorAll('.nav-link[data-view], .nav-brand[data-view]').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            showView(link.dataset.view);
        });
    });

    // Open a planet in the catalog detail sidebar (used by Mission Log and recommendations)
    async function openPlanet(planetId) {
        showView('catalog');
        try {
            const res = await fetch(`/api/planets/${planetId}`);
            const data = await res.json();
            if (data.status === 'success') {
                selectPlanet(data.planet);
                detailSidebar.scrollIntoView({ behavior: 'smooth', block: 'start' });
            } else {
                showToast(data.message || 'Planet not found.');
            }
        } catch (err) {
            showToast('Could not load planet: ' + err.message);
        }
    }

    // 11. Add to Mission Log modal
    addToMissionBtn.addEventListener('click', () => {
        if (!state.selectedPlanetId) return;
        if (!requireUser(openMissionModal)) return;
        openMissionModal();
    });

    async function openMissionModal() {
        const user = getUser();
        if (!user) return;
        modalPlanetName.textContent = dtPlanetName.textContent;
        missionNotes.value = '';
        newLogTitle.value = '';
        newLogTitle.style.display = 'none';
        missionLogSelect.innerHTML = '<option value="">Loading your logs...</option>';
        missionModal.style.display = 'flex';

        try {
            const res = await fetch(`/api/logs?user_id=${user.user_id}`);
            const data = await res.json();
            missionLogSelect.innerHTML = '';
            if (data.status === 'success') {
                data.logs.forEach(log => {
                    const opt = document.createElement('option');
                    opt.value = log.log_id;
                    opt.textContent = `${log.title} (${log.planet_count})`;
                    missionLogSelect.appendChild(opt);
                });
            } else {
                showToast(data.message || 'Could not load your mission logs.');
            }
            const newOpt = document.createElement('option');
            newOpt.value = 'new';
            newOpt.textContent = '+ Create new log...';
            missionLogSelect.appendChild(newOpt);

            // no logs yet: go straight to creating one
            if (missionLogSelect.options.length === 1) {
                missionLogSelect.value = 'new';
                newLogTitle.style.display = 'block';
            }
        } catch (err) {
            missionLogSelect.innerHTML = '';
            showToast('Could not load your mission logs: ' + err.message);
        }
    }

    missionLogSelect.addEventListener('change', () => {
        newLogTitle.style.display = missionLogSelect.value === 'new' ? 'block' : 'none';
    });

    const hideModal = () => { missionModal.style.display = 'none'; };
    closeModalBtn.addEventListener('click', hideModal);
    cancelModalBtn.addEventListener('click', hideModal);
    window.addEventListener('click', (e) => {
        if (e.target === missionModal) hideModal();
        if (e.target === loginModal) hideLogin();
    });

    saveLogBtn.addEventListener('click', async () => {
        const user = getUser();
        if (!user) {
            hideModal();
            requireUser();
            return;
        }
        const pName = dtPlanetName.textContent;
        const planetId = state.selectedPlanetId;
        const notes = missionNotes.value.trim();
        let logId = missionLogSelect.value;
        if (!logId) return;

        saveLogBtn.disabled = true;
        try {
            // create the new log first, then add the planet to it
            if (logId === 'new') {
                const title = newLogTitle.value.trim();
                if (!title) {
                    showToast('Please give the new log a title.');
                    return;
                }
                const created = await sendJson('POST', '/api/logs', { user_id: user.user_id, title: title, description: '' });
                if (created.status !== 'success') {
                    showToast(created.message || 'Could not create the log.');
                    return;
                }
                logId = created.log.log_id;
            }

            const data = await sendJson('POST', `/api/logs/${logId}/entries`, {
                user_id: user.user_id,
                planet_id: planetId,
                notes: notes
            });
            if (data.status === 'success') {
                hideModal();
                const s = data.summary;
                showToast(`Saved ${pName} to "${s.title}" — ${s.planet_count} planets, ${s.habitable_count} Earth-like`);
                refreshBookmarkCount(planetId);
            } else {
                showToast(data.message || 'Could not save the planet.');
            }
        } catch (err) {
            showToast('Could not save the planet: ' + err.message);
        } finally {
            saveLogBtn.disabled = false;
        }
    });

    async function refreshBookmarkCount(planetId) {
        try {
            const res = await fetch(`/api/planets/${planetId}`);
            const data = await res.json();
            if (data.status === 'success' && state.selectedPlanetId === planetId) {
                dtBookmarkCount.textContent = `${data.planet.bookmark_count} saves`;
            }
        } catch (err) {
            console.error('Failed to refresh bookmark count:', err);
        }
    }

    // 12. Mission Log view
    let currentLogId = null;

    async function loadMissionLogView() {
        const user = getUser();
        if (!user) {
            logList.innerHTML = '<p class="muted-text">Sign in to see your mission logs.</p>';
            logDetail.innerHTML = '<p class="muted-text">Sign in with your username (try space_explorer_1).</p>';
            recoGrid.innerHTML = '';
            requireUser(loadMissionLogView);
            return;
        }
        await loadLogs();
        if (currentLogId) {
            loadLogDetail(currentLogId);
        } else {
            logDetail.innerHTML = '<p class="muted-text">Select a mission log to see its planets.</p>';
        }
        loadRecommendations();
    }

    // reload the log list and the open log after a write
    async function refreshLogs() {
        await loadLogs();
        if (currentLogId) {
            loadLogDetail(currentLogId);
        } else {
            logDetail.innerHTML = '<p class="muted-text">Select a mission log to see its planets.</p>';
        }
    }

    async function loadLogs() {
        const user = getUser();
        if (!user) return;
        try {
            const res = await fetch(`/api/logs?user_id=${user.user_id}`);
            const data = await res.json();
            if (data.status !== 'success') {
                logList.innerHTML = `<p class="muted-text">${escapeHtml(data.message)}</p>`;
                return;
            }
            if (currentLogId && !data.logs.find(log => log.log_id === currentLogId)) {
                currentLogId = null;
            }
            if (data.logs.length === 0) {
                logList.innerHTML = '<p class="muted-text">No mission logs yet. Create one above.</p>';
                return;
            }

            logList.innerHTML = '';
            data.logs.forEach(log => {
                const card = document.createElement('div');
                card.className = `log-card ${log.log_id === currentLogId ? 'active' : ''}`;
                card.innerHTML = `
                    <h4>${escapeHtml(log.title)}</h4>
                    ${log.description ? `<p>${escapeHtml(log.description)}</p>` : ''}
                    <div class="log-badges">
                        <span class="count-badge">${Number(log.planet_count)} planets</span>
                        <span class="count-badge count-earth">${Number(log.habitable_count)} Earth-like</span>
                    </div>
                `;
                card.addEventListener('click', () => {
                    currentLogId = log.log_id;
                    document.querySelectorAll('.log-card').forEach(c => c.classList.remove('active'));
                    card.classList.add('active');
                    loadLogDetail(log.log_id);
                });
                logList.appendChild(card);
            });
        } catch (err) {
            logList.innerHTML = `<p class="muted-text">${escapeHtml(err.message)}</p>`;
        }
    }

    createLogBtn.addEventListener('click', async () => {
        const user = requireUser(loadMissionLogView);
        if (!user) return;
        const title = logTitleInput.value.trim();
        if (!title) {
            showToast('Please enter a title for the log.');
            return;
        }
        try {
            const data = await sendJson('POST', '/api/logs', {
                user_id: user.user_id,
                title: title,
                description: logDescInput.value.trim()
            });
            if (data.status === 'success') {
                logTitleInput.value = '';
                logDescInput.value = '';
                currentLogId = data.log.log_id;
                showToast(`Created "${data.log.title}"`);
                refreshLogs();
            } else {
                showToast(data.message || 'Could not create the log.');
            }
        } catch (err) {
            showToast('Could not create the log: ' + err.message);
        }
    });

    async function loadLogDetail(logId) {
        const user = getUser();
        if (!user) return;
        try {
            const res = await fetch(`/api/logs/${logId}/entries?user_id=${user.user_id}`);
            const data = await res.json();
            if (data.status !== 'success') {
                currentLogId = null;
                logDetail.innerHTML = `<p class="muted-text">${escapeHtml(data.message)}</p>`;
                return;
            }
            renderLogDetail(data.log, data.entries);
        } catch (err) {
            logDetail.innerHTML = `<p class="muted-text">${escapeHtml(err.message)}</p>`;
        }
    }

    function renderLogDetail(log, entries) {
        const user = getUser();
        logDetail.innerHTML = `
            <div class="log-detail-header">
                <div class="log-header-text">
                    <h3 class="panel-title">${escapeHtml(log.title)}</h3>
                    <p class="muted-text">${escapeHtml(log.description) || 'No description.'}</p>
                    <div class="log-badges">
                        <span class="count-badge">${Number(log.planet_count)} planets</span>
                        <span class="count-badge count-earth">${Number(log.habitable_count)} Earth-like</span>
                    </div>
                </div>
                <div class="entry-actions">
                    <button class="btn-outline" data-action="edit">Edit</button>
                    <button class="btn-outline btn-danger" data-action="delete">Delete log</button>
                </div>
            </div>
            <div class="log-edit-form" style="display: none;">
                <div class="form-group">
                    <label>Title</label>
                    <input type="text" class="edit-title" maxlength="100">
                </div>
                <div class="form-group">
                    <label>Description</label>
                    <textarea class="edit-desc" rows="2" maxlength="500"></textarea>
                </div>
                <div class="entry-actions">
                    <button class="btn-outline" data-action="cancel-edit">Cancel</button>
                    <button class="btn-solid" data-action="save-edit">Save</button>
                </div>
            </div>
            <div class="entry-list"></div>
        `;

        const header = logDetail.querySelector('.log-detail-header');
        const editForm = logDetail.querySelector('.log-edit-form');
        const editTitle = logDetail.querySelector('.edit-title');
        const editDesc = logDetail.querySelector('.edit-desc');

        logDetail.querySelector('[data-action="edit"]').addEventListener('click', () => {
            editTitle.value = log.title || '';
            editDesc.value = log.description || '';
            header.style.display = 'none';
            editForm.style.display = 'block';
        });

        logDetail.querySelector('[data-action="cancel-edit"]').addEventListener('click', () => {
            editForm.style.display = 'none';
            header.style.display = 'flex';
        });

        logDetail.querySelector('[data-action="save-edit"]').addEventListener('click', async () => {
            const title = editTitle.value.trim();
            if (!title) {
                showToast('Title cannot be empty.');
                return;
            }
            try {
                const data = await sendJson('PUT', `/api/logs/${log.log_id}`, {
                    user_id: user.user_id,
                    title: title,
                    description: editDesc.value.trim()
                });
                if (data.status === 'success') {
                    showToast('Mission log updated.');
                    refreshLogs();
                } else {
                    showToast(data.message || 'Could not update the log.');
                }
            } catch (err) {
                showToast('Could not update the log: ' + err.message);
            }
        });

        logDetail.querySelector('[data-action="delete"]').addEventListener('click', async () => {
            if (!confirm(`Delete "${log.title}" and all its planets?`)) return;
            try {
                const res = await fetch(`/api/logs/${log.log_id}?user_id=${user.user_id}`, { method: 'DELETE' });
                const data = await res.json();
                if (data.status === 'success') {
                    currentLogId = null;
                    showToast('Mission log deleted.');
                    refreshLogs();
                    loadRecommendations();
                } else {
                    showToast(data.message || 'Could not delete the log.');
                }
            } catch (err) {
                showToast('Could not delete the log: ' + err.message);
            }
        });

        const list = logDetail.querySelector('.entry-list');
        if (!entries || entries.length === 0) {
            list.innerHTML = '<p class="muted-text">No planets yet. Use "Add to Mission Log" on any planet in the catalog.</p>';
            return;
        }

        entries.forEach(en => {
            const row = document.createElement('div');
            row.className = 'entry-row';
            row.innerHTML = `
                <div class="entry-head">
                    <div>
                        <a href="#" class="entry-name">${escapeHtml(en.planet_name)}</a>
                        <span class="entry-star">${escapeHtml(en.star_name)} System</span>
                    </div>
                    ${en.is_habitable ? '<span class="badge badge-hz">HZ +</span>' : ''}
                </div>
                <div class="entry-stats">
                    <span>Radius: ${fmtNum(en.radius, 2, ' R⊕')}</span>
                    <span>Period: ${fmtNum(en.orbital_period, 1, ' d')}</span>
                    <span>Distance: ${fmtNum(en.distance_ly, 1, ' ly')}</span>
                    <span>ESI: ${fmtEsi(en.earth_similarity_index)}</span>
                </div>
                <textarea class="entry-notes" rows="2" maxlength="500" placeholder="Add research notes..."></textarea>
                <div class="entry-actions">
                    <button class="btn-outline" data-action="save-notes">Save notes</button>
                    <button class="btn-outline btn-danger" data-action="remove">Remove</button>
                </div>
            `;
            const notesBox = row.querySelector('.entry-notes');
            notesBox.value = en.notes || '';

            row.querySelector('.entry-name').addEventListener('click', (e) => {
                e.preventDefault();
                openPlanet(en.planet_id);
            });

            row.querySelector('[data-action="save-notes"]').addEventListener('click', async () => {
                try {
                    const data = await sendJson('PUT', `/api/entries/${en.entry_id}`, {
                        user_id: user.user_id,
                        notes: notesBox.value.trim()
                    });
                    if (data.status === 'success') {
                        showToast(`Notes saved for ${en.planet_name}.`);
                        refreshLogs();
                    } else {
                        showToast(data.message || 'Could not save notes.');
                    }
                } catch (err) {
                    showToast('Could not save notes: ' + err.message);
                }
            });

            row.querySelector('[data-action="remove"]').addEventListener('click', async () => {
                try {
                    const res = await fetch(`/api/entries/${en.entry_id}?user_id=${user.user_id}`, { method: 'DELETE' });
                    const data = await res.json();
                    if (data.status === 'success') {
                        showToast(`Removed ${en.planet_name} from the log.`);
                        refreshLogs();
                        loadRecommendations();
                    } else {
                        showToast(data.message || 'Could not remove the planet.');
                    }
                } catch (err) {
                    showToast('Could not remove the planet: ' + err.message);
                }
            });

            list.appendChild(row);
        });
    }

    // "Recommended for you" (calls the RecommendPlanets stored procedure)
    async function loadRecommendations() {
        const user = getUser();
        if (!user) {
            recoGrid.innerHTML = '';
            return;
        }
        recoGrid.innerHTML = '<p class="muted-text">Finding planets for you...</p>';
        try {
            const res = await fetch(`/api/recommendations?user_id=${user.user_id}`);
            const data = await res.json();
            if (data.status !== 'success') {
                recoGrid.innerHTML = `<p class="muted-text">${escapeHtml(data.message)}</p>`;
                return;
            }
            if (data.planets.length === 0) {
                recoGrid.innerHTML = '<p class="muted-text">No recommendations yet.</p>';
                return;
            }
            recoGrid.innerHTML = '';
            data.planets.forEach(p => {
                const card = document.createElement('div');
                card.className = 'reco-card';
                card.innerHTML = `
                    <h4>${escapeHtml(p.planet_name)}</h4>
                    <p class="entry-star">${escapeHtml(p.star_name)} System</p>
                    <div class="reco-esi">ESI ${fmtEsi(p.earth_similarity_index)}</div>
                    <p class="reco-reason">${escapeHtml(p.reason)}</p>
                `;
                card.addEventListener('click', () => openPlanet(p.planet_id));
                recoGrid.appendChild(card);
            });
        } catch (err) {
            recoGrid.innerHTML = `<p class="muted-text">${escapeHtml(err.message)}</p>`;
        }
    }

    // 13. Compare (up to 3 planets side by side)
    addToCompareBtn.addEventListener('click', () => {
        const planetId = state.selectedPlanetId;
        if (!planetId) return;
        const pName = dtPlanetName.textContent;
        if (state.compareIds.includes(planetId)) {
            showToast(`${pName} is already in Compare.`);
            return;
        }
        if (state.compareIds.length >= 3) {
            showToast('Compare holds up to 3 planets');
            return;
        }
        state.compareIds.push(planetId);
        showToast(`Added ${pName} to Compare (${state.compareIds.length}/3).`);
    });

    async function renderCompare() {
        if (state.compareIds.length === 0) {
            compareContent.innerHTML = `
                <div class="empty-state">
                    <h3>Nothing to compare yet</h3>
                    <p>Select a planet in the catalog and press "Compare" to add it here.</p>
                </div>
            `;
            return;
        }
        compareContent.innerHTML = '<div class="loading-state"><div class="spinner"></div><p>Loading planets...</p></div>';

        try {
            const results = await Promise.all(state.compareIds.map(id =>
                fetch(`/api/planets/${id}`).then(res => res.json())
            ));
            const planets = results.filter(d => d.status === 'success').map(d => d.planet);

            const rows = [
                ['Host star', p => escapeHtml(p.star_name) || '—'],
                ['Category', p => escapeHtml(p.category) || '—'],
                ['Radius', p => fmtNum(p.radius, 2, ' R⊕')],
                ['Mass', p => fmtNum(p.mass, 2, ' M⊕')],
                ['Orbital period', p => fmtNum(p.orbital_period, 1, ' days')],
                ['Eq. temperature', p => fmtNum(p.eq_temp, 0, ' K')],
                ['Distance', p => fmtNum(p.distance_ly, 1, ' ly')],
                ['ESI', p => fmtEsi(p.earth_similarity_index)],
                ['Habitable zone (AU)', p => hzText(p)],
                ['Discovery facility', p => escapeHtml(p.discovery_facility) || '—'],
                ['Discovery year', p => fmtNum(p.disc_year, 0, '')],
                ['Community saves', p => fmtNum(p.bookmark_count, 0, '')]
            ];

            let html = '<div class="compare-scroll"><table class="compare-table"><thead><tr><th></th>';
            planets.forEach(p => {
                html += `<th>${escapeHtml(p.planet_name)} <button class="compare-remove" data-id="${Number(p.planet_id)}" title="Remove">&times;</button></th>`;
            });
            html += '</tr></thead><tbody>';
            rows.forEach(([label, getValue]) => {
                html += `<tr><td class="compare-label">${label}</td>`;
                planets.forEach(p => { html += `<td>${getValue(p)}</td>`; });
                html += '</tr>';
            });
            html += '</tbody></table></div>';
            compareContent.innerHTML = html;

            compareContent.querySelectorAll('.compare-remove').forEach(btn => {
                btn.addEventListener('click', () => {
                    const id = parseInt(btn.dataset.id);
                    state.compareIds = state.compareIds.filter(x => x !== id);
                    renderCompare();
                });
            });
        } catch (err) {
            compareContent.innerHTML = `<p class="muted-text">${escapeHtml(err.message)}</p>`;
        }
    }

    // Helpers: number formatting
    function fmtNum(value, digits, unit) {
        if (value === null || value === undefined || value === '') return '—';
        return `${Number(value).toFixed(digits)}${unit}`;
    }

    function fmtEsi(esi) {
        if (esi === null || esi === undefined) return '—';
        return `${Math.round(Number(esi) * 100)}%`;
    }

    function hzText(planet) {
        if (planet.hz_inner_limit == null || planet.hz_outer_limit == null) return 'Not modeled';
        return `${Number(planet.hz_inner_limit).toFixed(3)} – ${Number(planet.hz_outer_limit).toFixed(3)} AU`;
    }

    // Helper: Toast Notification
    function showToast(message) {
        const toast = document.getElementById('toastNotification');
        const toastMsg = document.getElementById('toastMessage');
        if (!toast || !toastMsg) return;

        toastMsg.textContent = message;
        toast.classList.add('show');
        setTimeout(() => {
            toast.classList.remove('show');
        }, 3200);
    }

    function renderEmptyState() {
        cardsGrid.innerHTML = `
            <div class="empty-state">
                <span style="font-size: 2.5rem; margin-bottom: 0.5rem;">🔭</span>
                <h3>No exoplanets found</h3>
                <p>Try loosening your search query or filter criteria.</p>
            </div>
        `;
        paginationBar.style.display = 'none';
        visibleCount.textContent = '0';
    }

    function renderErrorState(msg) {
        cardsGrid.innerHTML = `
            <div class="empty-state">
                <span style="font-size: 2.5rem; margin-bottom: 0.5rem; color: var(--accent-rose);">⚠️</span>
                <h3>Database Connection Notice</h3>
                <p>${escapeHtml(msg || 'Unable to retrieve planets from database.')}</p>
            </div>
        `;
    }

    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // Initial Data Load
    renderUserBadge();
    loadCatalogStats();
    loadFacilities();
    fetchPlanets();
    if (location.hash && location.hash !== '#catalog') showView(location.hash.slice(1));
});