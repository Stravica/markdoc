import { Menu, Submenu, MenuItem, CheckMenuItem, PredefinedMenuItem } from '@tauri-apps/api/menu';
import { platform } from '@tauri-apps/plugin-os';

export interface MenuCallbacks {
  onFileNew: () => void;
  onFileOpen: () => void;
  onFileClose: () => void;
  onFileSave: () => void;
  onFileSaveAs: () => void;
  onToggleMode: () => void;
  onOpenRecentFile: (filePath: string) => void;
}

export class MenuManager {
  private menuItems: Map<string, MenuItem | CheckMenuItem> = new Map();
  private recentFilesSubmenu: Submenu | null = null;
  private callbacks: MenuCallbacks | null = null;
  private currentPlatform: string | null = null;

  constructor() {}

  /**
   * Initialize the application menu with all items
   */
  async initialize(callbacks: MenuCallbacks): Promise<void> {
    this.callbacks = callbacks;
    this.currentPlatform = await platform();
    await this.createApplicationMenu();
  }

  /**
   * Create the complete application menu
   */
  private async createApplicationMenu(): Promise<void> {
    // Create menu items with IDs for later reference
    const newItem = await MenuItem.new({
      text: 'New',
      id: 'file_new',
      accelerator: 'CmdOrCtrl+N',
      action: () => this.callbacks?.onFileNew()
    });

    const openItem = await MenuItem.new({
      text: 'Open...',
      id: 'file_open',
      accelerator: 'CmdOrCtrl+O',
      action: () => this.callbacks?.onFileOpen()
    });

    const closeItem = await MenuItem.new({
      text: 'Close',
      id: 'file_close',
      accelerator: 'CmdOrCtrl+W',
      enabled: false, // Initially disabled
      action: () => this.callbacks?.onFileClose()
    });

    const saveItem = await MenuItem.new({
      text: 'Save',
      id: 'file_save',
      accelerator: 'CmdOrCtrl+S',
      enabled: false, // Initially disabled
      action: () => this.callbacks?.onFileSave()
    });

    const saveAsItem = await MenuItem.new({
      text: 'Save As...',
      id: 'file_save_as',
      accelerator: 'CmdOrCtrl+Shift+S',
      enabled: false, // Initially disabled
      action: () => this.callbacks?.onFileSaveAs()
    });

    const toggleModeItem = await MenuItem.new({
      text: 'Toggle Edit/View Mode',
      id: 'toggle_mode',
      accelerator: 'CmdOrCtrl+E',
      enabled: false, // Initially disabled
      action: () => this.callbacks?.onToggleMode()
    });

    // Store menu items for later updates
    this.menuItems.set('file_new', newItem);
    this.menuItems.set('file_open', openItem);
    this.menuItems.set('file_close', closeItem);
    this.menuItems.set('file_save', saveItem);
    this.menuItems.set('file_save_as', saveAsItem);
    this.menuItems.set('toggle_mode', toggleModeItem);

    // Create separator
    const separator = await PredefinedMenuItem.new({ item: 'Separator' });
    const separator2 = await PredefinedMenuItem.new({ item: 'Separator' });
    const separator3 = await PredefinedMenuItem.new({ item: 'Separator' });

    // Create Recent Files submenu (initially with placeholder)
    const recentPlaceholder = await MenuItem.new({
      text: 'No recent files',
      enabled: false
    });

    this.recentFilesSubmenu = await Submenu.new({
      text: 'Recent Files',
      items: [recentPlaceholder]
    });

    // Create File submenu
    const fileSubmenu = await Submenu.new({
      text: 'File',
      items: [
        newItem,
        openItem,
        closeItem,
        separator,
        saveItem,
        saveAsItem,
        separator2,
        toggleModeItem,
        separator3,
        this.recentFilesSubmenu
      ]
    });

    // Create Edit menu with standard items
    const editSubmenu = await Submenu.new({
      text: 'Edit',
      items: [
        await PredefinedMenuItem.new({ item: { Undo: {} } }),
        await PredefinedMenuItem.new({ item: { Redo: {} } }),
        await PredefinedMenuItem.new({ item: 'Separator' }),
        await PredefinedMenuItem.new({ item: { Cut: {} } }),
        await PredefinedMenuItem.new({ item: { Copy: {} } }),
        await PredefinedMenuItem.new({ item: { Paste: {} } }),
        await PredefinedMenuItem.new({ item: { SelectAll: {} } })
      ]
    });

    // Create the main menu
    const menu = await Menu.new({
      items: [fileSubmenu, editSubmenu]
    });

    // Set the menu based on platform
    if (this.currentPlatform === 'macos') {
      await menu.setAsAppMenu();
    } else {
      await menu.setAsWindowMenu();
    }
  }

  /**
   * Update the enabled state of menu items based on document state
   */
  async updateDocumentMenuState(hasDocument: boolean, hasUnsavedChanges: boolean): Promise<void> {
    // Update Close, Save, Save As, and Toggle Mode based on document state
    const closeItem = this.menuItems.get('file_close');
    const saveItem = this.menuItems.get('file_save');
    const saveAsItem = this.menuItems.get('file_save_as');
    const toggleModeItem = this.menuItems.get('toggle_mode');

    if (closeItem) {
      await closeItem.setEnabled(hasDocument);
    }

    if (saveItem) {
      await saveItem.setEnabled(hasDocument && hasUnsavedChanges);
    }

    if (saveAsItem) {
      await saveAsItem.setEnabled(hasDocument);
    }

    if (toggleModeItem) {
      await toggleModeItem.setEnabled(hasDocument);
    }
  }

  /**
   * Update the Toggle Mode menu item text to reflect current mode
   */
  async updateToggleModeText(isEditMode: boolean): Promise<void> {
    const toggleModeItem = this.menuItems.get('toggle_mode');
    if (toggleModeItem) {
      const text = isEditMode ? 'Switch to View Mode' : 'Switch to Edit Mode';
      await toggleModeItem.setText(text);
    }
  }

  /**
   * Update the recent files submenu
   */
  async updateRecentFiles(recentFiles: string[]): Promise<void> {
    if (!this.recentFilesSubmenu) return;

    // Clear existing items
    const currentItems = await this.recentFilesSubmenu.items();
    for (const item of currentItems) {
      await this.recentFilesSubmenu.remove(item);
    }

    if (recentFiles.length === 0) {
      // Add placeholder if no recent files
      const placeholder = await MenuItem.new({
        text: 'No recent files',
        enabled: false
      });
      await this.recentFilesSubmenu.append(placeholder);
    } else {
      // Add recent files
      for (const filePath of recentFiles) {
        const fileName = filePath.split('/').pop() || filePath.split('\\').pop() || filePath;
        const recentItem = await MenuItem.new({
          text: fileName,
          action: () => this.callbacks?.onOpenRecentFile(filePath)
        });
        await this.recentFilesSubmenu.append(recentItem);
      }

      // Add separator and clear recent files option
      await this.recentFilesSubmenu.append(
        await PredefinedMenuItem.new({ item: 'Separator' })
      );

      const clearItem = await MenuItem.new({
        text: 'Clear Recent Files',
        action: () => {
          // This will be handled by the App component
          // by clearing localStorage and updating state
          this.updateRecentFiles([]);
        }
      });
      await this.recentFilesSubmenu.append(clearItem);
    }
  }

  /**
   * Enable or disable specific menu items
   */
  async setMenuItemEnabled(itemId: string, enabled: boolean): Promise<void> {
    const item = this.menuItems.get(itemId);
    if (item) {
      await item.setEnabled(enabled);
    }
  }

  /**
   * Get the enabled state of a menu item
   */
  async isMenuItemEnabled(itemId: string): Promise<boolean> {
    const item = this.menuItems.get(itemId);
    if (item) {
      return await item.isEnabled();
    }
    return false;
  }
}