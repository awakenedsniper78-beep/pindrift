// The guess map: country names in English, clear borders, and streets when you zoom in.
// Vector map from OpenFreeMap (free, no key). If it cannot start, plain OpenStreetMap tiles take over.
{
const STYLE = 'https://tiles.openfreemap.org/styles/liberty', MAX_ZOOM = 19;
const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error(src)); document.head.append(s); });
const css = document.createElement('style');
css.textContent = '.leaflet-gl-layer{overflow:hidden}.leaflet-gl-layer .maplibregl-canvas-container,.leaflet-gl-layer canvas{position:absolute;left:0;top:0}.leaflet-gl-layer .maplibregl-control-container{display:none}';
document.head.append(css);

const NAME = ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']];
// When names would overlap on the small world view, these win.
const BIG = ['Russia', 'China', "People's Republic of China", 'United States', 'United States of America', 'Canada', 'Brazil', 'Australia', 'India', 'Argentina', 'Kazakhstan', 'Algeria', 'Mexico', 'Indonesia', 'Japan', 'France', 'Germany', 'Spain', 'Egypt', 'South Africa', 'Democratic Republic of the Congo'];
function restyle(style) {
  for (const l of style.layers) {
    l.layout ??= {}; l.paint ??= {};
    if (l.type === 'symbol' && JSON.stringify(l.layout['text-field'] ?? '').includes('name')) l.layout['text-field'] = NAME;
    if (l.id.startsWith('label_country')) {
      delete l.minzoom;
      l.layout['text-size'] = ['interpolate', ['linear'], ['zoom'], 0, 10, 2, 12, 5, 18];
      l.layout['text-padding'] = 1;
      l.layout['symbol-sort-key'] = ['match', NAME, BIG, 0, 1];
      l.layout['text-variable-anchor'] = ['center', 'left', 'right', 'top', 'bottom'];
      l.layout['text-radial-offset'] = .3;
      Object.assign(l.paint, { 'text-color': '#4a1f3d', 'text-halo-color': '#fff', 'text-halo-width': 1.6 });
    }
    if (l.id === 'boundary_2' || l.id === 'boundary_disputed') Object.assign(l.paint, { 'line-color': '#8a3d6f', 'line-opacity': 1, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, .7, 3, 1.3, 6, 2, 12, 3.5] });
    if (l.id === 'boundary_3') Object.assign(l.paint, { 'line-color': '#a98a9f', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, .7, 10, 1.6] });
  }
  return style;
}
let ready;
const load = () => ready ??= (async () => {
  const style = fetch(STYLE, { signal: AbortSignal.timeout(12000) }).then(r => { if (!r.ok) throw new Error('style ' + r.status); return r.json(); });
  style.catch(() => {});
  await script('vendor/maplibre-gl.js'); await script('vendor/leaflet-maplibre-gl.js');
  return restyle(await style);
})();

window.Basemap = m => {
  m.setMaxZoom(MAX_ZOOM);
  let layer, plain = false;
  const fallback = () => {
    if (plain) return; plain = true;
    // With no WebGL the layer is only half added; give it something to remove so it detaches cleanly.
    if (layer) { layer._glMap ??= { remove() {} }; try { layer.remove(); } catch {} }
    m.getContainer().style.background = '';
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: MAX_ZOOM, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(m);
  };
  load().then(style => {
    layer = L.maplibreGL({ style: structuredClone(style) });
    layer.addTo(m);
    const sea = style.layers.find(l => l.id === 'water')?.paint?.['fill-color'];
    if (typeof sea === 'string') m.getContainer().style.background = sea;
    const gl = layer.getMaplibreMap();
    let up = false; gl.once('load', () => { up = true; });
    // Before the first load an error on the map data means there is nothing to show.
    gl.on('error', e => { if (!up && e.sourceId === 'openmaptiles') fallback(); });
    gl.on('webglcontextlost', () => setTimeout(fallback));
  }).catch(fallback);
};
}
