const menuToggle = document.querySelector('#menu-toggle');
const sidebar = document.querySelector('#sidebar');
const mobileScrim = document.querySelector('#mobile-scrim');
const toast = document.querySelector('#toast');
const resultDialog = document.querySelector('#result-dialog');
const profileToggle = document.querySelector('#profile-toggle');
const profileDropdown = document.querySelector('#profile-dropdown');
const systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
const locationInput = document.querySelector('#issue-location');
let toastTimer;
let locationMapTimer;
let locationSearchRequest = 0;
let googleMapsJavaScriptApiKey = '';
let googleMapsEmbedApiKey = '';
let locationMap;
let locationMarker;
let locationGeocoder;
let isEmbeddedMapFallback = false;

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
}

function showEmbeddedMap(query) {
  const mapFrame = document.querySelector('#location-map-frame');
  const embedFrame = document.querySelector('#location-map-embed');
  const mapEmpty = document.querySelector('#location-map-empty');
  if (!mapFrame || !embedFrame || !mapEmpty || !googleMapsEmbedApiKey) return;

  const embedUrl = new URL('https://www.google.com/maps/embed/v1/place');
  embedUrl.searchParams.set('key', googleMapsEmbedApiKey);
  embedUrl.searchParams.set('q', String(query || '').trim() || '20.5937, 78.9629');
  embedUrl.searchParams.set('zoom', '16');
  embedUrl.searchParams.set('region', 'IN');
  mapFrame.hidden = true;
  embedFrame.src = embedUrl.toString();
  embedFrame.hidden = false;
  mapEmpty.hidden = true;
}

function useEmbeddedMapFallback() {
  locationSearchRequest += 1;
  window.clearTimeout(locationMapTimer);
  isEmbeddedMapFallback = true;
  if (locationMarker) {
    locationMarker.setMap(null);
    locationMarker = null;
  }
  locationMap = null;
  locationGeocoder = null;
  if (googleMapsEmbedApiKey) {
    showEmbeddedMap(locationInput?.value);
    return true;
  }
  const mapEmpty = document.querySelector('#location-map-empty');
  if (mapEmpty) {
    mapEmpty.textContent = 'The interactive map is unavailable. Configure GOOGLE_MAPS_EMBED_API_KEY to show the map fallback.';
    mapEmpty.hidden = false;
  }
  return false;
}

function applySystemTheme() {
  const dark = systemTheme.matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const metaThemeColor = document.querySelector('meta[name="theme-color"]');
  if (metaThemeColor) metaThemeColor.content = dark ? '#111c1a' : '#123b3a';
}
if (systemTheme) systemTheme.addEventListener('change', applySystemTheme);
applySystemTheme();

if (profileToggle && profileDropdown) {
  function setProfileOpen(isOpen) {
    profileDropdown.hidden = !isOpen;
    profileToggle.setAttribute('aria-expanded', String(isOpen));
    profileToggle.setAttribute('aria-label', isOpen ? 'Close account profile' : 'Open account profile');
  }
  profileToggle.addEventListener('click', () => setProfileOpen(profileToggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('.profile-control')) setProfileOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !profileDropdown.hidden) {
      setProfileOpen(false);
      profileToggle.focus();
    }
  });
  profileDropdown.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => setProfileOpen(false)));
  const profileSettings = document.querySelector('#profile-settings');
  if (profileSettings) {
    profileSettings.addEventListener('click', () => {
      setProfileOpen(false);
      showToast('Account settings are not available in this preview.');
    });
  }
}

if (sidebar && mobileScrim && menuToggle) {
  function setMenuOpen(isOpen) {
    sidebar.classList.toggle('is-open', isOpen);
    mobileScrim.classList.toggle('is-visible', isOpen);
    mobileScrim.hidden = !isOpen;
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
    document.body.classList.toggle('menu-open', isOpen);
  }
  menuToggle.addEventListener('click', () => setMenuOpen(menuToggle.getAttribute('aria-expanded') !== 'true'));
  mobileScrim.addEventListener('click', () => setMenuOpen(false));
}

fetch('/api/auth/me').then((response) => response.ok ? response.json() : null).then((data) => {
  const fullName = data?.user?.fullName;
  if (!fullName) return;
  const profileName = document.querySelector('.profile-name');
  const profileCardName = document.querySelector('#profile-card-name');
  if (profileName) profileName.textContent = fullName;
  if (profileCardName) profileCardName.textContent = fullName;
  const initials = fullName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  document.querySelectorAll('.account-avatar, .profile-card-avatar').forEach((avatar) => { avatar.textContent = initials; });
}).catch(() => {});

const issueType = document.querySelector('#issue-type');
if (issueType && new URLSearchParams(window.location.search).get('type') === 'water-quality') issueType.value = 'Water quality concern';
const issueDescription = document.querySelector('#issue-description');
if (issueDescription) {
  issueDescription.addEventListener('input', () => {
    const counter = document.querySelector('#char-count');
    if (counter) counter.textContent = `${issueDescription.value.length} / 500`;
  });
}

function getLocationCoordinates(value) {
  const coordinates = String(value || '').match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  if (!coordinates) return null;
  const lat = Number(coordinates[1]);
  const lng = Number(coordinates[2]);
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

function updateGoogleMapsLink() {
  const mapLink = document.querySelector('#open-google-maps');
  const query = locationInput?.value.trim();
  if (!mapLink) return;
  if (!query) {
    mapLink.hidden = true;
    mapLink.removeAttribute('href');
    return;
  }
  const mapUrl = new URL('https://www.google.com/maps/search/');
  mapUrl.searchParams.set('api', '1');
  mapUrl.searchParams.set('query', query);
  mapLink.href = mapUrl.toString();
  mapLink.hidden = false;
}

function setSelectedLocation(location) {
  if (!locationInput || !locationMap) return;
  const position = typeof location.lat === 'function' && typeof location.lng === 'function'
    ? { lat: location.lat(), lng: location.lng() }
    : { lat: Number(location.lat), lng: Number(location.lng) };
  if (!Number.isFinite(position.lat) || !Number.isFinite(position.lng)) return;

  const requestId = ++locationSearchRequest;
  locationInput.value = `${position.lat.toFixed(6)}, ${position.lng.toFixed(6)}`;
  updateGoogleMapsLink();
  moveMapToLocation(position);
  if (!locationGeocoder) return;

  locationGeocoder.geocode({ location: position }, (results, status) => {
    if (requestId !== locationSearchRequest) return;
    if (status === window.google.maps.GeocoderStatus.OK && results[0]?.formatted_address) {
      locationInput.value = results[0].formatted_address;
      updateGoogleMapsLink();
    } else if (status === window.google.maps.GeocoderStatus.ZERO_RESULTS) {
      showToast('No street address was found for this map location.');
    } else if (status === window.google.maps.GeocoderStatus.REQUEST_DENIED) {
      const fallbackAvailable = useEmbeddedMapFallback();
      showToast(fallbackAvailable
        ? 'Address lookup is unavailable. Showing the location in the Google Maps preview.'
        : 'Address lookup is unavailable. Enable the Geocoding API or configure the Embed API key.');
    } else {
      showToast('Could not look up this address. Please try again.');
    }
  });
}

function moveMapToLocation(position) {
  if (!locationMap) return;
  window.clearTimeout(locationMapTimer);
  locationMap.panTo(position);
  if (locationMap.getZoom() < 16) locationMap.setZoom(16);
  if (locationMarker) {
    locationMarker.setPosition(position);
  } else {
    locationMarker = new window.google.maps.Marker({ map: locationMap, position, draggable: true });
    locationMarker.addListener('dragend', (event) => setSelectedLocation(event.latLng));
  }
}

function searchLocationOnMap(query) {
  const requestId = ++locationSearchRequest;
  const searchText = query.trim();
  if (!locationGeocoder || searchText.length < 3) return;

  if (getLocationCoordinates(searchText)) {
    setSelectedLocation(getLocationCoordinates(searchText));
    return;
  }

  locationGeocoder.geocode({ address: searchText }, (results, status) => {
    if (requestId !== locationSearchRequest) return;
    if (status === window.google.maps.GeocoderStatus.OK && results[0]) {
      locationInput.value = results[0].formatted_address || searchText;
      updateGoogleMapsLink();
      moveMapToLocation(results[0].geometry.location);
    } else if (status === window.google.maps.GeocoderStatus.ZERO_RESULTS) {
      showToast('No matching location found. Try adding a city or landmark.');
    } else if (status === window.google.maps.GeocoderStatus.REQUEST_DENIED) {
      const fallbackAvailable = useEmbeddedMapFallback();
      showToast(fallbackAvailable
        ? 'Location search is unavailable. Showing the search in the Google Maps preview.'
        : 'Location search is unavailable. Enable the Geocoding API or configure the Embed API key.');
    } else {
      showToast('Could not search this location. Please try again.');
    }
  });
}

function updateMapForLocationInput() {
  const query = locationInput.value.trim();
  if (isEmbeddedMapFallback) {
    if (query.length >= 3) showEmbeddedMap(query);
  } else if (locationMap) {
    searchLocationOnMap(query);
  }
}

function initializeLocationMap() {
  const mapFrame = document.querySelector('#location-map-frame');
  const mapEmpty = document.querySelector('#location-map-empty');
  if (isEmbeddedMapFallback || !mapFrame || !mapEmpty || !window.google || !window.google.maps) return;

  mapFrame.hidden = false;
  locationMap = new window.google.maps.Map(mapFrame, {
    center: { lat: 20.5937, lng: 78.9629 },
    zoom: 5,
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
  });
  locationGeocoder = new window.google.maps.Geocoder();
  locationMap.addListener('click', (event) => {
    if (event.latLng) setSelectedLocation(event.latLng);
  });
  const coordinates = getLocationCoordinates(locationInput?.value);
  if (coordinates) {
    setSelectedLocation(coordinates);
  } else if (locationInput?.value.trim()) {
    searchLocationOnMap(locationInput.value);
  }
  mapEmpty.hidden = true;
}

window.initIssueLocationMap = initializeLocationMap;
window.gm_authFailure = () => {
  const fallbackAvailable = useEmbeddedMapFallback();
  showToast(fallbackAvailable
    ? 'Interactive map is unavailable. Showing the Google Maps preview instead.'
    : 'Interactive map is unavailable. Check both Google Maps API keys.');
};

async function loadGoogleMapsConfig() {
  try {
    const response = await fetch('/api/user/google-maps-config');
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Could not load Google Maps configuration.');
    if (typeof result.googleMapsJavaScriptApiKey !== 'string' || typeof result.googleMapsEmbedApiKey !== 'string') {
      throw new Error('Google Maps configuration is invalid.');
    }
    googleMapsJavaScriptApiKey = result.googleMapsJavaScriptApiKey.trim();
    googleMapsEmbedApiKey = result.googleMapsEmbedApiKey.trim();
    if (!googleMapsJavaScriptApiKey && !googleMapsEmbedApiKey) {
      throw new Error('Google Maps is not configured. Set GOOGLE_MAPS_JS_API_KEY and/or GOOGLE_MAPS_EMBED_API_KEY in your .env file.');
    }
    if (!googleMapsJavaScriptApiKey) {
      useEmbeddedMapFallback();
      return;
    }

    const scriptUrl = new URL('https://maps.googleapis.com/maps/api/js');
    scriptUrl.searchParams.set('key', googleMapsJavaScriptApiKey);
    scriptUrl.searchParams.set('callback', 'initIssueLocationMap');
    const mapsScript = document.createElement('script');
    mapsScript.src = scriptUrl.toString();
    mapsScript.async = true;
    mapsScript.onerror = () => {
      const fallbackAvailable = useEmbeddedMapFallback();
      showToast(fallbackAvailable
        ? 'Interactive map could not be loaded. Showing the Google Maps preview instead.'
        : 'Interactive map could not be loaded. Check both Google Maps API keys.');
    };
    document.head.append(mapsScript);
  } catch (error) {
    const mapFrame = document.querySelector('#location-map-frame');
    const mapEmpty = document.querySelector('#location-map-empty');
    if (mapFrame) mapFrame.hidden = true;
    if (mapEmpty) mapEmpty.textContent = error.message || 'Could not load Google Maps configuration.';
    showToast(error.message || 'Could not load Google Maps configuration.');
  }
}

if (locationInput) {
  updateGoogleMapsLink();
  locationInput.addEventListener('input', () => {
    updateGoogleMapsLink();
    locationSearchRequest += 1;
    window.clearTimeout(locationMapTimer);
    locationMapTimer = window.setTimeout(updateMapForLocationInput, 600);
  });
  locationInput.addEventListener('change', () => {
    updateGoogleMapsLink();
    locationSearchRequest += 1;
    window.clearTimeout(locationMapTimer);
    updateMapForLocationInput();
  });
  loadGoogleMapsConfig();
}

const issueImageInput = document.querySelector('#issue-image');
if (issueImageInput) {
  issueImageInput.addEventListener('change', (event) => {
    const [file] = event.target.files;
    const filename = document.querySelector('#upload-filename');
    if (!file) {
      if (filename) filename.textContent = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      event.target.value = '';
      if (filename) filename.textContent = '';
      showToast('That photo is over 10 MB. Please choose a smaller image.');
      return;
    }
    if (filename) filename.textContent = file.name;
  });
}

const locateButton = document.querySelector('#locate-button');
if (locationInput && locateButton) {
  locateButton.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast('This browser does not support location access.');
      locationInput.focus();
      return;
    }
    if (!window.isSecureContext) {
      showToast('Browser location permission requires HTTPS or localhost. Open this page using a secure address.');
      locationInput.focus();
      return;
    }
    locateButton.disabled = true;
    showToast('Finding your location...');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        locateButton.disabled = false;
        const position = { lat: coords.latitude, lng: coords.longitude };
        if (locationMap && !isEmbeddedMapFallback) {
          setSelectedLocation(position);
        } else {
          locationInput.value = `${position.lat.toFixed(6)}, ${position.lng.toFixed(6)}`;
          updateGoogleMapsLink();
          if (isEmbeddedMapFallback) showEmbeddedMap(locationInput.value);
        }
        showToast('Current location added and map updated.');
      },
      (error) => {
        locateButton.disabled = false;
        const message = error.code === 1
          ? 'Location is blocked. Open this site’s browser permissions, set Location to Allow, then reload and try again.'
          : error.code === 3
            ? 'Finding your location timed out. Please try again.'
            : 'Your current location is unavailable. Check your device location settings and try again.';
        showToast(message);
        locationInput.focus();
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

function openConfirmation({ title, message, reference }) {
  const kicker = document.querySelector('#dialog-kicker');
  const dialogTitle = document.querySelector('#dialog-title');
  const dialogCopy = document.querySelector('#dialog-copy');
  const referenceNumber = document.querySelector('#reference-number');
  if (kicker) kicker.textContent = 'REPORT RECEIVED';
  if (dialogTitle) dialogTitle.textContent = title;
  if (dialogCopy) dialogCopy.textContent = message;
  if (referenceNumber) referenceNumber.textContent = reference;
  if (resultDialog) resultDialog.showModal();
}

function resetLocationMap() {
  locationSearchRequest += 1;
  window.clearTimeout(locationMapTimer);
  updateGoogleMapsLink();
  if (isEmbeddedMapFallback) {
    showEmbeddedMap('');
    return;
  }
  if (locationMap) {
    locationMap.setCenter({ lat: 20.5937, lng: 78.9629 });
    locationMap.setZoom(5);
  }
  if (locationMarker) {
    locationMarker.setMap(null);
    locationMarker = null;
  }
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(reader.result));
    reader.addEventListener('error', () => reject(new Error('Could not read the selected photo.')));
    reader.readAsDataURL(file);
  });
}

const issueForm = document.querySelector('#issue-form');
if (issueForm) {
  issueForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!form.reportValidity()) return;
    const payload = Object.fromEntries(new FormData(form).entries());
    delete payload.image;
    try {
      const photo = issueImageInput?.files?.[0];
      if (photo) {
        payload.imageDataUrl = await readAsDataUrl(photo);
        payload.imageName = photo.name;
      }
      const response = await fetch('/api/user/issues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Your report could not be saved. Please try again.');
      openConfirmation({ title: 'Thanks for letting us know.', message: 'Your report has been saved and sent to your ward team.', reference: result.reference });
      form.reset();
      resetLocationMap();
      const counter = document.querySelector('#char-count');
      if (counter) counter.textContent = '0 / 500';
      const uploadFilename = document.querySelector('#upload-filename');
      if (uploadFilename) uploadFilename.textContent = '';
    } catch (error) {
      showToast(error.message);
    }
  });
}

const dialogCloseButton = document.querySelector('.dialog-close');
if (dialogCloseButton && resultDialog) dialogCloseButton.addEventListener('click', () => resultDialog.close());
const dialogDoneButton = document.querySelector('.dialog-done');
if (dialogDoneButton && resultDialog) dialogDoneButton.addEventListener('click', () => resultDialog.close());
if (resultDialog) resultDialog.addEventListener('click', (event) => { if (event.target === resultDialog) resultDialog.close(); });
