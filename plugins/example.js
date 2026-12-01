/* Example Flowboard plugin — loaded as a classic script.
   Plugins can add board-menu items and command-palette commands. */
'use strict';

  (window.Flowboard || {}).registerPlugin?.({
    id: 'example-plugin',
    name: 'Example plugin',
    description: 'Adds a board menu item that counts cards.',
    boardMenu(board) {
      return {
        label: 'Count cards (plugin)',
        icon: 'grid',
        onSelect: () => toast(`${board.title} has ${boardCardCount(board)} active cards.`),
      };
    },
    commands() {
      return [{ label: 'Plugin: show board counts', icon: 'grid', run: () => toast(state.boards.map((b) => `${b.title}: ${boardCardCount(b)}`).join(' · ')) }];
    },
  });
