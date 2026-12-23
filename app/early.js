// Runs before the first paint so a first launch opens on the blue intro, never on a flash of the app.
if (location.search.includes('intro')) document.documentElement.dataset.intro = 'on'
