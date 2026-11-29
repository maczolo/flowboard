/* Editor-only type documentation for Flowboard's classic scripts.
   This file is never loaded by the browser and does not add a build step. */
declare global {
  interface FlowLabel { id: string; name: string; color: string }
  interface FlowMember { id: string; name: string; color: string }
  interface FlowCheckItem { id: string; text: string; done: boolean }
  interface FlowComment { id: string; author: string; text: string; ts: number; mentions?: string[] }
  interface FlowAttachment {
    id: string; name: string; size: number; type: string; ts: number;
    blobKey?: string; data?: string; // data only in legacy exports
  }
  interface FlowActivity { id: string; ts: number; icon: string; text: string; target?: string }
  interface FlowTemplate { id: string; title: string; desc: string; checklist: string[]; labels?: string[]; members?: string[] }
  interface FlowField { id: string; name: string; type: 'text' | 'number' | 'date' | 'select'; options?: string[] }
  interface FlowRule {
    id: string; name: string; trigger: 'created' | 'moved' | 'label'; targetId: string;
    action: 'label' | 'move' | 'due-done' | 'archive' | 'due-offset'; actionId: string; value: number;
  }
  interface FlowCard {
    id: string; title: string; desc: string;
    labels: string[]; due: number | null; dueDone: boolean; dueRecurrence?: '' | 'daily' | 'weekly' | 'monthly';
    remind?: boolean; remindedOn?: string;
    members: string[]; checklist: FlowCheckItem[]; comments: FlowComment[];
    attachments: FlowAttachment[]; activity: FlowActivity[]; fieldValues: Record<string, string | number>;
    cover: null | { type: 'color' | 'image'; value: string };
    createdAt: number; updatedAt: number; archived?: boolean;
  }
  interface FlowList { id: string; title: string; cards: FlowCard[]; archived?: boolean }
  interface FlowBoard {
    id: string; title: string; bg: string; starred: boolean; createdAt: number;
    labels: FlowLabel[]; members: FlowMember[]; lists: FlowList[];
    activity: FlowActivity[]; lastSeen: number;
    templates: FlowTemplate[]; fields: FlowField[]; rules: FlowRule[];
  }
  interface AppState { version: number; boards: FlowBoard[]; activeBoardId?: string | null }
  interface UIState {
    view: 'home' | 'board' | 'work' | 'portfolio'; boardId: string | null; q: string;
    filters: { labels: string[]; members: string[]; due: string; fields: Record<string, string> };
    theme: 'light' | 'dark'; modal: null | { boardId: string; cardId: string };
    selection: Set<string>; pendingTemplate: FlowTemplate | null;
    viewMode: 'board' | 'calendar' | 'table' | 'timeline' | 'map' | 'photos' | 'tv'; calendarMonth: number | null;
    swimlane: null | { type: 'member' | 'label'; id: string }; descPreview: boolean;
    expandedLists: Set<string>;
    server: { url: string; token: string; user: FlowMember & { role: 'owner' | 'member' | 'viewer' } | null; connected: boolean; source: EventSource | null; presence: Array<FlowMember & { role: string }> };
    remoteCursors: Map<string, { name: string; role: string; boardId: string; cardId: string; x: number; y: number; ts: number }>;
  }

  /** Current persisted document. Declared with `let` in src/00-core.js. */
  var state: AppState;
  /** Ephemeral view state. Declared with `const` in src/00-core.js. */
  var ui: UIState;

  function activeBoard(): FlowBoard | null;
  function getCard(board: FlowBoard, cardId: string): { card: FlowCard; list: FlowList } | null;
  function save(message?: string): void;
  function render(): void;
  function renderModal(): void;
  function openCard(cardId: string): void;
  function logActivity(board: FlowBoard, text: string, iconName?: string, target?: string): void;
  function logCard(card: FlowCard, text: string, iconName?: string): void;
  function runRules(board: FlowBoard, event: { type: 'card-created' | 'card-moved' | 'label-added'; card: FlowCard; list?: FlowList; from?: FlowList; to?: FlowList; label?: FlowLabel }): void;
  function mergeStates(local: AppState, remote: AppState): AppState;
  function markdownToHtml(text: string, board?: FlowBoard | null): string;
  function openCommandPalette(): void;
  function exportCalendar(board: FlowBoard): void;
  function openSavedFilters(board?: FlowBoard): void;
}

export {};
