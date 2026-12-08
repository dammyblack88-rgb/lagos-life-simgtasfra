(function () {
	const search = new URLSearchParams(window.location.search);
	const countrySelect = document.getElementById('country');
	const regionSelect = document.getElementById('region');
	const lifePathSelect = document.getElementById('life-path');
	const originCards = document.getElementById('origin-cards');
	const districtSelect = document.getElementById('district');
	const territorySelect = document.getElementById('territory');
	const territoryCards = document.getElementById('territory-cards');
	const modeSelect = document.getElementById('mode');
	const worldSelect = document.getElementById('world');
	const status = document.getElementById('launcher-status');
	const continueButton = document.getElementById('continue-adventure');
	const settingsToggle = document.getElementById('settings-toggle');
	const settingsPanel = document.getElementById('launcher-settings');
	const newGameButton = document.getElementById('new-game');
	const controlsToggle = document.getElementById('controls-toggle');
	const controlsOverlay = document.getElementById('controls-overlay');
	const controlsClose = document.getElementById('controls-close');
	const form = document.getElementById('lagos-launcher');
	const startStorageKey = 'lagos-open-world-start-v1';

	if (!countrySelect || !regionSelect || !lifePathSelect || !originCards ||
		!districtSelect || !territorySelect || !territoryCards || !modeSelect ||
		!worldSelect || !status || !continueButton || !settingsToggle ||
		!settingsPanel || !newGameButton || !controlsToggle || !controlsOverlay ||
		!controlsClose || !form) {
		console.error('Lagos start-frame controls are missing from the page.');
		return;
	}

	function readStorage(key) {
		try {
			return window.localStorage.getItem(key);
		} catch (error) {
			console.error('Unable to read local game data from storage.', error);
			return null;
		}
	}

	function hideStartFrame() {
		form.style.display = 'none';
	}

	function option(value, label) {
		const item = document.createElement('option');
		item.value = value;
		item.textContent = label;
		return item;
	}

	function populateRegions(manifest, selectedRegion) {
		while (regionSelect.firstChild) {
			regionSelect.removeChild(regionSelect.firstChild);
		}
		const country = manifest.countries.filter(function (entry) {
			return entry.id === countrySelect.value;
		})[0];
		if (!country) {
			throw new Error('Selected country is missing from CityRegionManifest.');
		}
		country.regions.forEach(function (region) {
			regionSelect.appendChild(option(
				region.id,
				region.name + (region.available ? '' : ' · map pack pending')
			));
		});
		const defaultRegion = country.regions.filter(function (region) {
			return region.id === selectedRegion;
		})[0] || country.regions.filter(function (region) {
			return region.available;
		})[0] || country.regions[0];
		regionSelect.value = defaultRegion.id;
	}

	function updateOriginSelection() {
		Array.prototype.forEach.call(originCards.children, function (card) {
			const selected = card.getAttribute('data-life-path') === lifePathSelect.value;
			card.setAttribute('aria-pressed', selected ? 'true' : 'false');
		});
	}

	function selectTerritory(territory, updateDistrict) {
		territorySelect.value = territory === 'island' ? 'island' : 'mainland';
		Array.prototype.forEach.call(territoryCards.children, function (card) {
			const selected = card.getAttribute('data-territory') === territorySelect.value;
			card.setAttribute('aria-pressed', selected ? 'true' : 'false');
		});
		if (updateDistrict) {
			districtSelect.value = territorySelect.value === 'island' ?
				'third_mainland_bridge' : 'maryland';
		}
	}

	function getStartOptions() {
		return {
			country: countrySelect.value,
			region: regionSelect.value,
			lifePath: lifePathSelect.value,
			territory: territorySelect.value,
			district: districtSelect.value,
			mode: modeSelect.value,
			world: worldSelect.value
		};
	}

	function applyStartOptions(options) {
		if (options.country) {
			countrySelect.value = options.country;
			populateRegions(window.lagosCityRegionManifest, options.region || '');
		}
		if (options.lifePath && lifePathSelect.querySelector('option[value="' + options.lifePath + '"]')) {
			lifePathSelect.value = options.lifePath;
			updateOriginSelection();
		}
		if (options.territory === 'island' || options.territory === 'mainland') {
			selectTerritory(options.territory, false);
		}
		if (options.district && districtSelect.querySelector('option[value="' + options.district + '"]')) {
			districtSelect.value = options.district;
		}
		if (options.mode === 'ultra' || options.mode === 'dev') {
			modeSelect.value = options.mode === 'ultra' ? 'high' : 'low';
		} else if (options.mode === 'low' || options.mode === 'medium' ||
			options.mode === 'high') {
			modeSelect.value = options.mode;
		}
		if (options.world === 'classic' || options.world === 'lagos') {
			worldSelect.value = options.world;
		}
	}

	function saveStartOptions(options) {
		try {
			window.localStorage.setItem(startStorageKey, JSON.stringify(options));
		} catch (error) {
			console.error('Unable to save the selected Lagos start options.', error);
		}
	}

	function updateAddress(options) {
		const nextSearch = new URLSearchParams();
		nextSearch.set('country', options.country);
		nextSearch.set('region', options.region);
		nextSearch.set('lifePath', options.lifePath);
		nextSearch.set('territory', options.territory);
		nextSearch.set('district', options.district);
		nextSearch.set('mode', options.mode);
		nextSearch.set('world', options.world);
		nextSearch.set('start', 'play');
		window.history.replaceState(null, '', window.location.pathname + '?' + nextSearch.toString());
	}

	function startAdventure(options, isNew) {
		if (isNew) {
			try {
				[
					'lagos-life-progress',
					'lagos-open-world-homes-v1',
					'lagos-open-world-story-v1',
					'lagos-open-world-start-v1',
					'oneworld-home-upgrades-v1',
					'oneworld-home-storage-v1',
					'oneworld-empire-v1',
					'oneworld-lagos-elections-v1',
					'oneworld-billboard-ads-v1'
				].forEach(function (key) {
					window.localStorage.removeItem(key);
				});
			} catch (error) {
				status.textContent = 'Could not reset the previous local save. No new game was started.';
				console.error('Unable to reset the previous Lagos save.', error);
				return;
			}
		}
		saveStartOptions(options);
		updateAddress(options);
		status.textContent = 'Preparing ' + options.district.replace(/_/g, ' ') + '…';
		Array.prototype.forEach.call(form.querySelectorAll('button, select'), function (control) {
			control.disabled = true;
		});

		if (options.world === 'classic') {
			status.textContent = 'Loading the original Sketchbook world.glb.';
			window.lagosWorld = new window.Sketchbook.World('/public/models/legacy/world.glb', {
				enableLagosSystems: false,
				graphicsTier: graphicsTierForMode(options.mode)
			});
			hideStartFrame();
			return;
		}

		window.Sketchbook.bootLagos({
			district: options.district,
			mode: options.mode,
			identity: {
				countryId: options.country,
				regionId: options.region,
				lifePathId: options.lifePath,
				territory: options.territory
			}
		}).then(function (world) {
			window.lagosWorld = world;
			hideStartFrame();
		}).catch(function (error) {
			status.textContent = 'Lagos failed to start. Check the browser console.';
			console.error('Lagos startup failed.', error);
			Array.prototype.forEach.call(form.querySelectorAll('button, select'), function (control) {
				control.disabled = false;
			});
		});
	}

	function graphicsTierForMode(mode) {
		if (mode === 'high' || mode === 'ultra') {
			return 'Ultra PBR Mode';
		}
		if (mode === 'medium') {
			return 'Balanced Mode';
		}
		return 'Dev Mode';
	}

	fetch('/public/MANIFEST/city-region-manifest.json')
		.then(function (response) {
			if (!response.ok) {
				throw new Error('HTTP ' + response.status + ' loading CityRegionManifest.');
			}
			return response.json();
		})
		.then(function (manifest) {
			if (!Array.isArray(manifest.countries) || !Array.isArray(manifest.life_paths)) {
				throw new Error('CityRegionManifest is missing countries or life paths.');
			}
			window.lagosCityRegionManifest = manifest;
			manifest.countries.forEach(function (country) {
				countrySelect.appendChild(option(country.id, country.flag + ' ' + country.name));
			});
			manifest.life_paths.forEach(function (path) {
				lifePathSelect.appendChild(option(
					path.id,
					path.name + ' · ₦' + path.starting_balance_ngn.toLocaleString('en-NG', {
						minimumFractionDigits: 2,
						maximumFractionDigits: 2
					})
				));
				const card = document.createElement('button');
				card.type = 'button';
				card.className = 'origin-card';
				card.setAttribute('data-life-path', path.id);
				card.setAttribute('aria-pressed', 'false');
				const title = document.createElement('strong');
				title.textContent = path.name;
				const summary = document.createElement('span');
				summary.textContent = path.description +
					'  Starting cash: ₦' + path.starting_balance_ngn.toLocaleString('en-NG', {
						minimumFractionDigits: 2,
						maximumFractionDigits: 2
					}) + '.';
				card.appendChild(title);
				card.appendChild(summary);
				card.addEventListener('click', function () {
					lifePathSelect.value = path.id;
					updateOriginSelection();
				});
				originCards.appendChild(card);
			});

			countrySelect.value = search.get('country') || 'NG';
			populateRegions(manifest, search.get('region') || 'ng_lagos');
			countrySelect.addEventListener('change', function () {
				populateRegions(manifest, '');
			});
			lifePathSelect.value = search.get('lifePath') || 'street_hustler';
			updateOriginSelection();

			const queryDistrict = search.get('district');
			const defaultTerritory = search.get('territory') ||
				(queryDistrict === 'third_mainland_bridge' ? 'island' : 'mainland');
			selectTerritory(defaultTerritory, false);
			districtSelect.value = queryDistrict ||
				(defaultTerritory === 'island' ? 'third_mainland_bridge' : 'maryland');
			territoryCards.addEventListener('click', function (event) {
				const target = event.target;
				const card = target.closest('[data-territory]');
				if (card) {
					selectTerritory(card.getAttribute('data-territory'), true);
				}
			});
			districtSelect.addEventListener('change', function () {
				selectTerritory(
					districtSelect.value === 'third_mainland_bridge' ? 'island' : 'mainland',
					false
				);
			});
			territorySelect.addEventListener('change', function () {
				selectTerritory(territorySelect.value, true);
			});

			const queryMode = search.get('mode');
			modeSelect.value = queryMode === 'ultra' || queryMode === 'high' ?
				'high' : queryMode === 'medium' ? 'medium' :
					queryMode === 'low' || queryMode === 'dev' ? 'low' : 'medium';
			worldSelect.value = search.get('world') || 'lagos';
			form.addEventListener('submit', function (event) {
				event.preventDefault();
				startAdventure(getStartOptions(), false);
			});
			continueButton.addEventListener('click', function () {
				const savedOptions = readStorage(startStorageKey);
				if (savedOptions !== null) {
					try {
						const parsed = JSON.parse(savedOptions);
						applyStartOptions(parsed);
					} catch (error) {
						status.textContent = 'Saved start options are invalid; choose New Adventure instead.';
						console.error('Unable to parse the saved Lagos start options.', error);
						return;
					}
				}
				startAdventure(getStartOptions(), false);
			});
			settingsToggle.addEventListener('click', function () {
				const opening = settingsPanel.hidden;
				settingsPanel.hidden = !opening;
				settingsToggle.setAttribute('aria-expanded', opening ? 'true' : 'false');
			});
			newGameButton.addEventListener('click', function () {
				startAdventure(getStartOptions(), true);
			});
			controlsToggle.addEventListener('click', function () {
				controlsOverlay.setAttribute('aria-hidden', 'false');
			});
			controlsClose.addEventListener('click', function () {
				controlsOverlay.setAttribute('aria-hidden', 'true');
			});
			controlsOverlay.addEventListener('click', function (event) {
				if (event.target === controlsOverlay) {
					controlsOverlay.setAttribute('aria-hidden', 'true');
				}
			});
			document.addEventListener('keydown', function (event) {
				if (event.code === 'Escape' &&
					controlsOverlay.getAttribute('aria-hidden') === 'false') {
					controlsOverlay.setAttribute('aria-hidden', 'true');
				}
			});

			const hasSave = readStorage(startStorageKey) !== null ||
				readStorage('lagos-life-progress') !== null;
			continueButton.hidden = !hasSave;
			const shouldAutoStart = search.get('start') === 'play';
			if (shouldAutoStart) {
				startAdventure(getStartOptions(), false);
			} else {
				status.textContent = 'Choose a territory and origin to begin your Lagos story.';
			}
		})
		.catch(function (error) {
			status.textContent = 'City and life profile data failed to load.';
			console.error('Unable to load CityRegionManifest.', error);
		});
}());
