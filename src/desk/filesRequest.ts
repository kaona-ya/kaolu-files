/** Files that Files, the Drop Shelf or the file manager hand to a page; `nonce` makes each request distinct. */
export interface FilesRequest {
  files: File[];
  nonce: number;
}
