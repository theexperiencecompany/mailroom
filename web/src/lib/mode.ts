/** Demo mode is part of the address, so a demo page can never be mistaken for a live one. */
export const DEMO = window.location.pathname.split("/")[1] === "demo";
export const BASE = DEMO ? "/demo" : "";
