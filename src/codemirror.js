import {EditorState, Compartment} from "@codemirror/state";
import {EditorView, keymap, lineNumbers, Decoration, ViewPlugin, WidgetType, drawSelection} from "@codemirror/view";
import {history, historyKeymap, defaultKeymap, indentWithTab} from "@codemirror/commands";
import {StreamLanguage, HighlightStyle, syntaxHighlighting, indentOnInput, indentService, foldService, foldKeymap} from "@codemirror/language";
import {tags} from "@lezer/highlight";
import {searchKeymap, openSearchPanel} from "@codemirror/search";
globalThis.SECodeMirror={EditorState,Compartment,EditorView,keymap,lineNumbers,Decoration,ViewPlugin,WidgetType,drawSelection,history,historyKeymap,defaultKeymap,indentWithTab,StreamLanguage,HighlightStyle,syntaxHighlighting,indentOnInput,indentService,foldService,foldKeymap,tags,searchKeymap,openSearchPanel};
