(function(u,a,R,i,n,y,p){"use strict";
const React=a.React,ReactNative=a.ReactNative,FluxDispatcher=a.FluxDispatcher;
const findByProps=R.findByProps,findByName=R.findByName;
const patcher=n.patcher,logger=n.logger,storage=i.storage,vendetta=n;
const Forms=y.Forms,useProxy=p.useProxy;
// Fondo personalizado: builds a Vendetta/Kettu/Revenge theme with a background image/GIF and selects it.
// UNVERIFIED in a real client: vendetta.themes API (themes, selectTheme, getCurrentTheme), the theme "background"
// field, the semantic color keys, and whether a GIF animates or a local file:// path is readable by the app.
const THEME_ID = "fondo-personalizado-plugin";
const THEME_URL = "https://yeruzadc.github.io/fondo/fondo-theme.json";   // hosted theme, installed with the client's own installer
const DEFAULT_URL = "https://yeruzadc.github.io/fondo/fondo.jpg";   // the bundled photo, hosted in the same repo
if (storage.customUrl === undefined) storage.customUrl = "";
if (storage.blur === undefined) storage.blur = "0";
if (storage.imgAlpha === undefined) storage.imgAlpha = "100";
if (storage.layerAlpha === undefined) storage.layerAlpha = "55";
if (storage.light === undefined) storage.light = false;
if (storage.prevThemeId === undefined) storage.prevThemeId = "";
if (storage.lastResult === undefined) storage.lastResult = "";
if (storage.diag === undefined) storage.diag = "";
storage.status = storage.lastResult || "Listo.";

const KEYS = [
  "BACKGROUND_PRIMARY", "BACKGROUND_SECONDARY", "BACKGROUND_SECONDARY_ALT", "BACKGROUND_TERTIARY",
  "BACKGROUND_MOBILE_PRIMARY", "BACKGROUND_MOBILE_SECONDARY", "BACKGROUND_FLOATING", "CHAT_BACKGROUND",
  "BG_BASE_PRIMARY", "BG_BASE_SECONDARY", "BG_BASE_TERTIARY", "BG_SURFACE_OVERLAY", "BG_SURFACE_RAISED"
];

function say(msg) { try { storage.status = String(msg); storage.lastResult = String(msg); } catch (e) {} logger.log("[Fondo] " + msg); }
function num(v, lo, hi, def) {
  const n = parseFloat(String(v).replace(",", "."));
  return isNaN(n) ? def : Math.max(lo, Math.min(hi, n));
}
function toast(msg) { try { vendetta.ui.toasts.showToast(msg); } catch (e) {} }

function normalizeSource(src) {
  src = String(src || "").trim();
  if (!src) return "";
  if (src.charAt(0) === "/") return "file://" + src;   // /storage/emulated/0/... -> file://
  return src;
}

function effectiveSource() { return normalizeSource(storage.customUrl) || DEFAULT_URL; }

function buildTheme() {
  const url = effectiveSource();
  const a = Math.round(num(storage.layerAlpha, 0, 100, 55) / 100 * 255).toString(16).padStart(2, "0");
  const base = (storage.light ? "#ffffff" : "#000000") + a;
  const sem = {};
  KEYS.forEach(function (k) { sem[k] = [base, base]; });   // same color in both slots: no dark/light ordering risk
  return {
    name: "Fondo personalizado", description: "Generado por el plugin Fondo personalizado",
    authors: [{ name: "YeruzaDC" }], spec: 2,
    semanticColors: sem, rawColors: {},
    background: { url: url, blur: num(storage.blur, 0, 50, 0), alpha: num(storage.imgAlpha, 0, 100, 100) / 100 }
  };
}

function themesApi() {
  const T = vendetta.themes;
  if (!T || !T.themes || typeof T.selectTheme !== "function")
    throw new Error("Este cliente no expone la API de temas al plugin. Usa el archivo fondo-theme.json como tema.");
  return T;
}

function restart() {
  try {
    const M = ReactNative.NativeModules && ReactNative.NativeModules.BundleUpdaterManager;
    if (M && M.reload) { M.reload(); return true; }
  } catch (e) {}
  return false;
}

async function applyBackground() {
  try {
    const T = themesApi();
    const data = buildTheme();
    const cur = T.getCurrentTheme && T.getCurrentTheme();
    if (cur && cur.id && cur.id !== THEME_ID) storage.prevThemeId = cur.id;
    T.themes[THEME_ID] = { id: THEME_ID, selected: false, data: data };
    await T.selectTheme(THEME_ID);
    if (!(T.themes[THEME_ID] && T.themes[THEME_ID].selected)) {
      await T.selectTheme(T.themes[THEME_ID]);   // some builds take the theme object instead of the id
    }
    say("Tema creado y seleccionado. Ahora pulsa 'Reiniciar app' (o cierra Discord por completo y abrelo).");
    toast("Fondo aplicado");
  } catch (e) { say("Error: " + (e && e.message ? e.message : e)); }
}

// Method A: let the client download and install the hosted theme itself (the same path as Themes > +).
async function applyOfficial() {
  try {
    const T = themesApi();
    if (typeof T.installTheme !== "function") throw new Error("Este cliente no tiene installTheme");
    const cur = T.getCurrentTheme && T.getCurrentTheme();
    if (cur && cur.id && cur.id !== THEME_ID && cur.id !== THEME_URL) storage.prevThemeId = cur.id;
    try { if (T.themes[THEME_URL] && typeof T.removeTheme === "function") await T.removeTheme(THEME_URL); } catch (e) {}
    say("Descargando el tema...");
    await T.installTheme(THEME_URL);
    await T.selectTheme(THEME_URL);
    if (!(T.themes[THEME_URL] && T.themes[THEME_URL].selected)) await T.selectTheme(T.themes[THEME_URL]);
    say("Tema del repositorio instalado y seleccionado. Ahora pulsa 'Reiniciar app'.");
    toast("Tema instalado");
  } catch (e) { say("Error (metodo oficial): " + (e && e.message ? e.message : e)); }
}

async function removeBackground() {
  try {
    const T = themesApi();
    const prev = storage.prevThemeId;
    if (prev && T.themes[prev]) {
      await T.selectTheme(prev);
      if (!T.themes[prev].selected) await T.selectTheme(T.themes[prev]);
    } else {
      await T.selectTheme(null);
    }
    say("Fondo quitado. Pulsa 'Reiniciar app' (o cierra Discord por completo y abrelo).");
  } catch (e) { say("Error: " + (e && e.message ? e.message : e)); }
}

function runDiag() {
  const L = [];
  try {
    const T = vendetta.themes;
    L.push("API de temas: " + (T ? "si" : "NO"));
    if (T) L.push("funciones: " + Object.keys(T).join(", "));
    const th = T && T.themes;
    L.push("temas instalados: " + (th ? Object.keys(th).length : "?"));
    const mine = th && th[THEME_ID];
    L.push("mi tema: " + (mine ? "existe, selected=" + mine.selected : "no existe"));
    const cur = T && typeof T.getCurrentTheme === "function" ? T.getCurrentTheme() : null;
    L.push("tema activo: " + (cur && cur.id ? cur.id : "ninguno"));
    const nt = (typeof globalThis !== "undefined" ? globalThis : window).__vendetta_theme;
    L.push("tema cargado al iniciar: " + (nt ? "si (fondo: " + (nt.data && nt.data.background ? "si" : "no") + ")" : "NO"));
    const mt = th && th[THEME_ID];
    if (mt && mt.data && mt.data.background) L.push("mi tema, fondo: " + mt.data.background.url);
    const ot = th && th[THEME_URL];
    L.push("tema del repo: " + (ot ? "existe, selected=" + ot.selected : "no instalado"));
    const g = typeof globalThis !== "undefined" ? globalThis : window;
    L.push("globales: " + (Object.keys(g).filter(function (k) { return /vendetta|revenge|kettu|theme/i.test(k); }).join(", ") || "(ninguna)"));
    L.push("reinicio nativo: " + (ReactNative.NativeModules && ReactNative.NativeModules.BundleUpdaterManager ? "si" : "no"));
  } catch (e) { L.push("error: " + (e && e.message ? e.message : e)); }
  storage.diag = L.join("\n");
}

function Settings() {
  useProxy(storage);
  const h = React.createElement;
  const { FormSection, FormRow, FormInput, FormSwitchRow, FormText } = Forms;
  const pad = { style: { marginLeft: 16, marginTop: 8, marginRight: 16 } };
  return h(ReactNative.ScrollView, { style: { paddingBottom: 24 } },
    h(FormSection, { title: "Foto incluida" },
      h(FormRow, { label: "Usar mi foto (fondo.jpg)", subLabel: "Borra el enlace de abajo y vuelve a la foto del repositorio",
        onPress: function () { storage.customUrl = ""; say("Se usara la foto incluida."); } })),
    h(FormSection, { title: "Otra foto o GIF (con enlace)" },
      h(FormInput, { title: "Enlace directo de la imagen o GIF", placeholder: "https://.../imagen.jpg  o  https://.../animado.gif",
        value: storage.customUrl, onChange: function (v) { storage.customUrl = v; },
        helpText: "Opcional. Si lo llenas, se usa en lugar de la foto incluida. Debe ser un enlace directo (termina en .jpg, .png o .gif)." }),
      h(FormText, pad, "Se usara: " + effectiveSource())),
    h(FormSection, { title: "Ajustes" },
      h(FormInput, { title: "Desenfoque (0-50)", value: String(storage.blur), keyboardType: "numeric",
        onChange: function (v) { storage.blur = v; } }),
      h(FormInput, { title: "Visibilidad de la imagen (0-100)", value: String(storage.imgAlpha), keyboardType: "numeric",
        onChange: function (v) { storage.imgAlpha = v; } }),
      h(FormInput, { title: "Opacidad de las capas de Discord (0-100)", value: String(storage.layerAlpha), keyboardType: "numeric",
        helpText: "Mas bajo = se ve mas la imagen; mas alto = mas legible.", onChange: function (v) { storage.layerAlpha = v; } }),
      h(FormSwitchRow, { label: "Capas claras (en vez de oscuras)", value: !!storage.light,
        onValueChange: function (v) { storage.light = v; } })),
    h(FormSection, { title: "Acciones" },
      h(FormRow, { label: "1A. Aplicar con el tema del repositorio", subLabel: "Metodo oficial: usa fondo-theme.json de tu repo fondo", onPress: applyOfficial }),
      h(FormRow, { label: "1B. Aplicar con mis ajustes", subLabel: "Metodo propio: usa el enlace, desenfoque y opacidades de arriba", onPress: applyBackground }),
      h(FormRow, { label: "2. Reiniciar app", subLabel: "Necesario para ver el fondo", onPress: function () { if (!restart()) say("No pude reiniciar solo: cierra Discord por completo y abrelo."); } }),
      h(FormRow, { label: "Quitar fondo", subLabel: "Vuelve a tu tema anterior", onPress: removeBackground }),
      h(FormText, pad, storage.status)),
    h(FormSection, { title: "Diagnostico" },
      h(FormRow, { label: "Revisar estado de temas", subLabel: "Muestra que partes funcionan en tu Kettu", onPress: runDiag }),
      h(FormText, pad, storage.diag || "(sin datos: pulsa Revisar estado de temas)")),
    h(FormText, pad, "El fondo es un tema: sigue activo aunque desactives el plugin. Para quitarlo usa 'Quitar fondo'."));
}

function onLoad() {}
function onUnload() {}
var g={onLoad:typeof onLoad==="function"?onLoad:undefined,onUnload:typeof onUnload==="function"?onUnload:undefined,settings:typeof Settings==="function"?Settings:undefined};
return u.default=g,Object.defineProperty(u,"__esModule",{value:!0}),u
})({},vendetta.metro.common,vendetta.metro,vendetta.plugin,vendetta,vendetta.ui.components,vendetta.storage);