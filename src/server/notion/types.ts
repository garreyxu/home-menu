export type NotionRichText = {
  plain_text?: string;
  annotations?: { bold?: boolean; italic?: boolean };
  /** Present on some Notion payloads. The recipe store never keeps it. */
  href?: string | null;
};

export type NotionProperty = {
  type?: string;
  title?: NotionRichText[];
  rich_text?: NotionRichText[];
  select?: { name?: string } | null;
  multi_select?: { name?: string }[] | null;
  checkbox?: boolean;
  number?: number | null;
  date?: { start?: string | null } | null;
  status?: { name?: string } | null;
  url?: string | null;
  files?: NotionFileItem[] | null;
  formula?: {
    type?: string;
    string?: string | null;
    number?: number | null;
  } | null;
};

export type NotionFile = {
  type?: string;
  file?: { url?: string };
  external?: { url?: string };
};

export type NotionFileItem = {
  name?: string;
  type?: string;
  file?: { url?: string; expiry_time?: string };
  external?: { url?: string };
};

export type NotionBlock = {
  id: string;
  type: string;
  has_children?: boolean;
  children?: NotionBlock[];
  image?: NotionFile;
  paragraph?: { rich_text?: NotionRichText[] };
  heading_1?: { rich_text?: NotionRichText[] };
  heading_2?: { rich_text?: NotionRichText[] };
  heading_3?: { rich_text?: NotionRichText[] };
  bulleted_list_item?: { rich_text?: NotionRichText[] };
  numbered_list_item?: { rich_text?: NotionRichText[] };
  to_do?: { rich_text?: NotionRichText[]; checked?: boolean };
  toggle?: { rich_text?: NotionRichText[] };
  quote?: { rich_text?: NotionRichText[] };
  callout?: { rich_text?: NotionRichText[] };
};

export type NotionPageSnapshot = {
  id: string;
  properties: Record<string, NotionProperty>;
  cover: NotionFile | null;
  /** Null when the body could not be read. Empty array means a blank page. */
  blocks: NotionBlock[] | null;
  blocksError?: string;
  /** Set when this page's properties or blocks could not be fetched. */
  fetchError?: string;
  /**
   * The page was listed, but its body was not read in this run.
   * It must stay on the wall. The next sync tries again.
   */
  deferred?: boolean;
};

export type DishBodyBlock =
  | { type: "paragraph"; text: string; children: DishBodyBlock[] }
  | {
      type: "heading";
      level: 1 | 2 | 3;
      text: string;
      children: DishBodyBlock[];
    }
  | { type: "bulleted_list_item"; text: string; children: DishBodyBlock[] }
  | { type: "numbered_list_item"; text: string; children: DishBodyBlock[] }
  | {
      type: "to_do";
      text: string;
      checked: boolean;
      children: DishBodyBlock[];
    }
  | { type: "toggle"; text: string; children: DishBodyBlock[] }
  | { type: "column_list"; columns: DishBodyBlock[][] }
  | { type: "quote"; text: string; children: DishBodyBlock[] }
  | { type: "callout"; text: string; children: DishBodyBlock[] }
  | { type: "divider" }
  | { type: "image" }
  | {
      type: "other";
      blockType: string;
      text: string;
      children: DishBodyBlock[];
    };

export type DishBody = { blocks: DishBodyBlock[] };

export const TRIED_PROPERTY_NAME = "已尝试?";
