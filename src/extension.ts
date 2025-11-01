import * as vscode from 'vscode';
import * as path from 'path';

interface Bookmark {
    filePath: string;
    line: number;
    character: number;
    label: string;
}

class BookmarkManager {
    private bookmarks: Map<number, Bookmark | null> = new Map();
    private decorations: Map<number, vscode.TextEditorDecorationType> = new Map();
    private context: vscode.ExtensionContext;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
        
        // Initialize bookmark map
        for (let i = 0; i <= 9; i++) {
            this.bookmarks.set(i, null);
            this.createDecoration(i);
        }

        // Load saved bookmarks
        this.loadBookmarks();

        // Update decorations when active editor changes
        vscode.window.onDidChangeActiveTextEditor(() => {
            this.updateDecorations();
        });

        // Update decorations when document changes
        vscode.workspace.onDidChangeTextDocument(() => {
            this.updateDecorations();
        });
    }

    private createDecoration(number: number): void {
        const decorationType = vscode.window.createTextEditorDecorationType({
            gutterIconPath: this.createGutterIcon(number),
            gutterIconSize: 'contain',
            overviewRulerColor: new vscode.ThemeColor('textLink.foreground'),
            overviewRulerLane: vscode.OverviewRulerLane.Left
        });
        this.decorations.set(number, decorationType);
    }

    private createGutterIcon(number: number): vscode.Uri {
        // Create SVG icon for gutter
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7" fill="#4FC3F7" stroke="#0277BD" stroke-width="1"/><text x="8" y="11" text-anchor="middle" font-size="10" font-weight="bold" fill="white">${number}</text></svg>`;
        
        // Encode SVG to base64 for data URI
        const encodedSvg = Buffer.from(svg).toString('base64');
        const uri = vscode.Uri.parse(`data:image/svg+xml;base64,${encodedSvg}`);
        return uri;
    }

    public toggleBookmark(number: number): void {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showInformationMessage('No active editor');
            return;
        }

        const currentBookmark = this.bookmarks.get(number);
        const currentFile = editor.document.uri.fsPath;
        const position = editor.selection.active;

        // Check if bookmark with this number already exists at current location
        if (currentBookmark &&
            currentBookmark.filePath === currentFile &&
            currentBookmark.line === position.line &&
            currentBookmark.character === position.character) {
            // Remove bookmark
            this.bookmarks.set(number, null);
            vscode.window.showInformationMessage(`Bookmark ${number} removed`);
        } else {
            // Set new bookmark
            const bookmark: Bookmark = {
                filePath: currentFile,
                line: position.line,
                character: position.character,
                label: number.toString()
            };
            this.bookmarks.set(number, bookmark);
            vscode.window.showInformationMessage(`Bookmark ${number} set`);
        }

        this.saveBookmarks();
        this.updateDecorations();
    }

    public goToBookmark(number: number): void {
        const bookmark = this.bookmarks.get(number);
        if (!bookmark) {
            vscode.window.showInformationMessage(`Bookmark ${number} is not set`);
            return;
        }

        // Check if file exists
        const fileUri = vscode.Uri.file(bookmark.filePath);
        vscode.workspace.fs.stat(fileUri).then(
            () => {
                // Open file and navigate to bookmark
                vscode.window.showTextDocument(fileUri).then(editor => {
                    const position = new vscode.Position(bookmark.line, bookmark.character);
                    editor.selection = new vscode.Selection(position, position);
                    editor.revealRange(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenter);
                });
            },
            () => {
                vscode.window.showWarningMessage(`File ${bookmark.filePath} not found. Removing bookmark.`);
                this.bookmarks.set(number, null);
                this.saveBookmarks();
                this.updateDecorations();
            }
        );
    }

    public listAllBookmarks(): void {
        const bookmarkList: string[] = [];
        for (let i = 0; i <= 9; i++) {
            const bookmark = this.bookmarks.get(i);
            if (bookmark) {
                const fileName = path.basename(bookmark.filePath);
                bookmarkList.push(`${i}: ${fileName}:${bookmark.line + 1}`);
            }
        }

        if (bookmarkList.length === 0) {
            vscode.window.showInformationMessage('No bookmarks set');
            return;
        }

        const items = bookmarkList.map(label => ({
            label: label,
            number: parseInt(label.split(':')[0])
        }));

        vscode.window.showQuickPick(items.map(item => item.label)).then(selected => {
            if (selected) {
                const number = parseInt(selected.split(':')[0]);
                this.goToBookmark(number);
            }
        });
    }

    private updateDecorations(): void {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            return;
        }

        const currentFile = editor.document.uri.fsPath;

        // Apply decorations for each number
        this.decorations.forEach((decoration, number) => {
            const bookmark = this.bookmarks.get(number);
            const ranges: vscode.Range[] = [];

            if (bookmark && bookmark.filePath === currentFile) {
                const position = new vscode.Position(bookmark.line, bookmark.character);
                ranges.push(new vscode.Range(position, position));
            }

            editor.setDecorations(decoration, ranges);
        });
    }

    private saveBookmarks(): void {
        const bookmarksData: any = {};
        this.bookmarks.forEach((bookmark, number) => {
            if (bookmark) {
                bookmarksData[number] = bookmark;
            }
        });
        this.context.workspaceState.update('ideabookmarks', bookmarksData);
    }

    private loadBookmarks(): void {
        const saved = this.context.workspaceState.get<any>('ideabookmarks', {});
        for (let i = 0; i <= 9; i++) {
            if (saved[i]) {
                this.bookmarks.set(i, saved[i]);
            }
        }
        this.updateDecorations();
    }

    public dispose(): void {
        this.decorations.forEach(decoration => decoration.dispose());
    }
}

export function activate(context: vscode.ExtensionContext) {
    const bookmarkManager = new BookmarkManager(context);

    // Register commands for setting/toggling bookmarks
    for (let i = 0; i <= 9; i++) {
        const toggleCommand = vscode.commands.registerCommand(
            `ideabookmarks.toggleBookmark${i}`,
            () => bookmarkManager.toggleBookmark(i)
        );
        context.subscriptions.push(toggleCommand);

        const goToCommand = vscode.commands.registerCommand(
            `ideabookmarks.goToBookmark${i}`,
            () => bookmarkManager.goToBookmark(i)
        );
        context.subscriptions.push(goToCommand);
    }

    // Command to list all bookmarks
    const listCommand = vscode.commands.registerCommand(
        'ideabookmarks.listAllBookmarks',
        () => bookmarkManager.listAllBookmarks()
    );
    context.subscriptions.push(listCommand);

    context.subscriptions.push({ dispose: () => bookmarkManager.dispose() });
}

export function deactivate() {}
