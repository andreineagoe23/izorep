/** pdfmake n-are tipuri proprii pentru varianta de browser; aici e doar ce folosim (`web/situatie-pdf.ts`). */
declare module "pdfmake/build/pdfmake.js" {
  const pdfMake: {
    addVirtualFileSystem(vfs: Record<string, string>): void;
    createPdf(document: object): { getBuffer(): Promise<Uint8Array> };
  };
  export default pdfMake;
}
declare module "pdfmake/build/vfs_fonts.js" {
  const vfs: Record<string, string>;
  export default vfs;
}
