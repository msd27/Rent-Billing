const pdfAssets = new URL("./invoice-pdf/", document.baseURI);
let pdfEditor;
let pdfViewer;

function openPdfEditor() {
  pdfEditor ??= import(new URL("pdf-lib.mjs", pdfAssets).href).catch((error) => {
    pdfEditor = null;
    throw error;
  });
  return pdfEditor;
}

function openPdfViewer() {
  pdfViewer ??= import(new URL("pdf.min.mjs", pdfAssets).href).then((viewer) => {
    viewer.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", pdfAssets).href;
    return viewer;
  }).catch((error) => {
    pdfViewer = null;
    throw error;
  });
  return pdfViewer;
}

export async function readInvoiceAttachment(file) {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const { PDFDocument } = await openPdfEditor();
    const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
    if (!pdf.getPageCount()) {
      throw new Error("Empty PDF");
    }
    return { file, pdf };
  }
  if (file.type.startsWith("image/") || /\.(avif|gif|heic|heif|jpe?g|png|webp)$/i.test(file.name)) {
    return { file };
  }
  throw new Error("Choose a PDF or photo");
}

export async function appendInvoicePdfs(invoicePdf, attachments) {
  const { PDFDocument } = await openPdfEditor();
  const combined = await PDFDocument.load(await invoicePdf.arrayBuffer(), { updateMetadata: false });
  for (const { pdf } of attachments) {
    const pages = await combined.copyPages(pdf, pdf.getPageIndices());
    pages.forEach((page) => combined.addPage(page));
  }
  return combined.save();
}

export async function getInvoiceAttachmentPage(attachment, pageNumber) {
  if (!attachment.preview) {
    const { getDocument } = await openPdfViewer();
    const data = new Uint8Array(await attachment.file.arrayBuffer());
    if (attachment.removed) {
      return null;
    }
    attachment.preview ??= getDocument({
      data,
      cMapUrl: new URL("cmaps/", pdfAssets).href,
      standardFontDataUrl: new URL("standard_fonts/", pdfAssets).href,
      iccUrl: new URL("iccs/", pdfAssets).href,
      wasmUrl: new URL("wasm/", pdfAssets).href,
    });
  }
  const document = await attachment.preview.promise;
  return document.getPage(pageNumber);
}

export function releaseInvoiceAttachment(attachment) {
  attachment.removed = true;
  attachment.preview?.destroy().catch(() => {});
}
