import "@lynx-js/web-core/client";
import type { LynxViewElement } from "@lynx-js/web-core/client";

function isLynxView(element: Element): element is LynxViewElement {
  return "updateGlobalProps" in element;
}

// Lynx for web drops CSS @media, so the page hands the reduced-motion setting to the tour
// through globalProps, where TourProvider reads it.
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const globalProps = () => ({ prefersReducedMotion: reduceMotion.matches });

await customElements.whenDefined("lynx-view");

const view = document.createElement("lynx-view");

if (!isLynxView(view)) throw new Error("lynx-view is not defined");

view.globalProps = globalProps();

view.setAttribute("url", "/main.web.bundle");

view.style.cssText = "display:block;width:100vw;height:100vh";

document.body.replaceChildren(view);

reduceMotion.addEventListener("change", () => view.updateGlobalProps(globalProps()));
