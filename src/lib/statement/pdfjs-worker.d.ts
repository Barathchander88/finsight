// The pdf.js worker module has no type declarations; importing it only registers
// globalThis.pdfjsWorker so pdf.js runs in the page instead of a Worker.
declare module "pdfjs-dist/legacy/build/pdf.worker.min.mjs";
