/**
 * @overview ccmjs-based web component for escape room inventory HUD
 * @author 
 * @license MIT License
 * @version 1.0.0
 *
 * Displays the player's collected items (keys, clues, tools) in real-time.
 * Subscribes to escape_logic and re-renders whenever state changes.
 * Supports optional drag-and-drop of items onto puzzle slots.
 */

( () => {

  const component = {

    name: 'inventory',

    ccm: 'https://ccmjs.github.io/ccm/versions/ccm-27.5.0.min.js',

    config: {
      "css": [ "ccm.load", "https://ccmjs.github.io/akless-components/libs/bootstrap-4/css/bootstrap.min.css" ],
      "helper": [ "ccm.load", "https://ccmjs.github.io/akless-components/modules/versions/helper-7.0.0.mjs" ],

      /**
       * Reference to the escape_logic instance (required).
       * In the escape_builder config, this is wired automatically.
       * In manual setup: logic: [ "ccm.instance", "./ccm.escape_logic.js", { ... } ]
       */
      // "logic": null,

      /**
       * Display label for the inventory panel.
       */
      "title": "🎒 Inventar",

      /**
       * If true, items can be dragged onto puzzle components that accept them.
       * Requires puzzle components to have a data-accepts-item attribute.
       */
      "drag_and_drop": true,

      /**
       * Called when user drags an item onto an accepting puzzle element.
       * @param {Object} item - the dragged inventory item
       * @param {Element} target - the drop target element
       */
      // "onuse": ( item, target ) => {}
    },

    Instance: function () {

      let $;
      const self = this;

      /** Shadow root — created once in buildShell */
      let shadow;

      /** Unsubscribe function returned by logic.subscribe() */
      let unsubscribe = null;

      // ─── Lifecycle ──────────────────────────────────────────────────────────

      this.init = async () => {
        $ = Object.assign( {}, this.ccm.helper, this.helper );
      };

      this.ready = async () => {
        // Subscribe to logic as soon as the instance is ready
        if ( self.logic && typeof self.logic.subscribe === 'function' ) {
          unsubscribe = self.logic.subscribe( ( state, event_type, event_data ) => {
            render( state, event_type );
          });
        }
      };

      this.start = async () => {
        // Build the static shell — the items list is filled by the subscriber
        buildShell();

        // If logic is already available and has state, render immediately
        if ( self.logic ) {
          render( self.logic.getValue(), 'init' );
        } else {
          renderEmpty();
        }
      };

      // ─── Rendering ──────────────────────────────────────────────────────────

      /**
       * Builds the static outer HTML structure of the HUD inside Shadow DOM.
       * Called once in start(). Items are updated separately via render().
       */
      function buildShell() {
        // Create shadow once
        if ( !shadow ) shadow = self.element.attachShadow( { mode: 'open' } );
        // korrigiert: Gerüst nur einmal aufbauen; vorher entstand es in ready() und start() je einmal (doppelte Anzeige)
        if ( shadow.querySelector( '#inventory-hud' ) ) return;

        // CSS custom properties allow theming from outside:
        //   ccm-inventory { --inv-border: #ff0000; --inv-bg: rgba(0,0,0,0.9); }
        const style = document.createElement( 'style' );
        style.textContent = `
          @keyframes pulse {
            from { opacity: 1; }
            to   { opacity: 0.6; }
          }
          :host {
            display: block;
          }
        `;
        shadow.appendChild( style );

        const hud = document.createElement( 'div' );
        hud.id = 'inventory-hud';
        hud.style.cssText = `
          position: fixed;
          bottom: 20px;
          right: 20px;
          z-index: 9000;
          background: var(--inv-bg, rgba(20, 20, 30, 0.92));
          border: 2px solid var(--inv-border, #7c5cbf);
          border-radius: 12px;
          padding: 12px 16px;
          min-width: 180px;
          max-width: 280px;
          box-shadow: 0 4px 24px rgba(0,0,0,0.5);
          font-family: 'Segoe UI', sans-serif;
          color: #fff;
          backdrop-filter: blur(4px);
        `;

        const title_el = document.createElement( 'div' );
        title_el.id = 'inventory-title';
        title_el.style.cssText = `
          font-size: 0.85rem;
          font-weight: bold;
          letter-spacing: 0.1em;
          margin-bottom: 10px;
          color: var(--inv-accent, #b39ddb);
          text-transform: uppercase;
        `;
        title_el.textContent = self.title;

        const items_el = document.createElement( 'div' );
        items_el.id = 'inventory-items';
        items_el.style.cssText = 'display: flex; flex-wrap: wrap; gap: 8px; min-height: 40px;';

        const empty_el = document.createElement( 'div' );
        empty_el.id = 'inventory-empty';
        empty_el.style.cssText = 'font-size: 0.8rem; color: #666; font-style: italic; display: none;';
        empty_el.textContent = 'Noch keine Gegenstände gesammelt.';

        const rooms_el = document.createElement( 'div' );
        rooms_el.id = 'inventory-rooms';
        rooms_el.style.cssText = 'margin-top: 10px; padding-top: 8px; border-top: 1px solid #333; font-size: 0.75rem;';

        hud.appendChild( title_el );
        hud.appendChild( items_el );
        hud.appendChild( empty_el );
        hud.appendChild( rooms_el );
        shadow.appendChild( hud );
      }

      /**
       * Full re-render of inventory items based on state snapshot.
       * Called every time logic notifies us.
       *
       * @param {Object} state - current game state from escape_logic
       * @param {string} event_type - type of state change event
       */
      function render( state, event_type ) {
        if ( !shadow || !shadow.querySelector( '#inventory-hud' ) ) buildShell();

        const items_el   = shadow.querySelector( '#inventory-items' );
        const empty_el   = shadow.querySelector( '#inventory-empty' );
        const rooms_el   = shadow.querySelector( '#inventory-rooms' );

        // ── Inventory items ────────────────────────────────────────────────
        items_el.innerHTML = '';

        if ( state.inventory && state.inventory.length > 0 ) {
          empty_el.style.display = 'none';
          items_el.style.display = 'flex';

          state.inventory.forEach( ( item, index ) => {
            const item_el = document.createElement( 'div' );
            item_el.title = item.name || item.id;
            item_el.style.cssText = `
              width: 40px;
              height: 40px;
              background: rgba(255,255,255,0.1);
              border: 1px solid var(--inv-border, #7c5cbf);
              border-radius: 8px;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 1.4rem;
              cursor: ${ self.drag_and_drop ? 'grab' : 'default' };
              transition: transform 0.2s, box-shadow 0.2s;
            `;
            item_el.textContent = item.icon || '📦';

            // Highlight new item with animation
            // korrigiert: nur den zuletzt hinzugefügten Gegenstand hervorheben, nicht alle
            if ( event_type === 'item_added' && index === state.inventory.length - 1 ) {
              item_el.style.animation = 'none';
              item_el.style.boxShadow = '0 0 12px #b39ddb';
              setTimeout( () => { item_el.style.boxShadow = 'none'; }, 1500 );
            }

            // Drag and drop
            if ( self.drag_and_drop ) {
              item_el.draggable = true;
              item_el.addEventListener( 'dragstart', e => {
                e.dataTransfer.setData( 'item_id', item.id );
                e.dataTransfer.setData( 'item_data', JSON.stringify( item ) );
                item_el.style.opacity = '0.5';
              });
              item_el.addEventListener( 'dragend', () => {
                item_el.style.opacity = '1';
              });
            }

            items_el.appendChild( item_el );
          });

        } else {
          empty_el.style.display = 'block';
          items_el.style.display = 'none';
        }

        // ── Room progress ──────────────────────────────────────────────────
        if ( self.logic && self.logic.getEscapeRoom ) {
          const escape_room = self.logic.getEscapeRoom();
          rooms_el.innerHTML = '';

          if ( escape_room && escape_room.rooms ) {
            escape_room.rooms.forEach( room => {
              const is_unlocked = state.unlocked_rooms.includes( room.id );
              const is_current  = state.current_room === room.id;
              const puzzles     = room.puzzles || [];
              const solved      = puzzles.filter( p => state.solved_puzzles[ p.id ] ).length;

              const row = document.createElement( 'div' );
              row.style.cssText = `
                display: flex;
                justify-content: space-between;
                align-items: center;
                padding: 3px 0;
                color: ${ is_current ? '#b39ddb' : ( is_unlocked ? '#aaa' : '#555' ) };
                font-weight: ${ is_current ? 'bold' : 'normal' };
              `;
              // korrigiert: Raumtitel als Text einsetzen statt über innerHTML (keine ungeprüfte HTML-Auswertung)
              const name_el = document.createElement( 'span' );
              name_el.textContent = ( is_unlocked ? '' : '🔒 ' ) + ( room.title || room.id );
              row.appendChild( name_el );
              if ( puzzles.length ) {
                const count_el = document.createElement( 'span' );
                count_el.textContent = `${ solved }/${ puzzles.length } ✓`;
                row.appendChild( count_el );
              }

              // Click to navigate if unlocked
              if ( is_unlocked && self.logic && !is_current ) {
                row.style.cursor = 'pointer';
                row.addEventListener( 'click', () => {
                  self.logic.navigateTo( room.id );
                });
              }

              rooms_el.appendChild( row );
            });
          }
        }

        // ── Win state ──────────────────────────────────────────────────────
        if ( state.finished && event_type === 'game_won' ) {
          showWinBanner();
        }
      }

      /** Shown initially when there is no logic connected */
      function renderEmpty() {
        const items_el = shadow.querySelector( '#inventory-items' );
        const empty_el = shadow.querySelector( '#inventory-empty' );
        if ( items_el ) items_el.style.display = 'none';
        if ( empty_el ) empty_el.style.display = 'block';
      }

      /** Celebratory win banner */
      function showWinBanner() {
        const hud = shadow.querySelector( '#inventory-hud' );
        if ( !hud ) return;
        const banner = document.createElement( 'div' );
        banner.style.cssText = `
          margin-top: 10px;
          padding: 8px;
          background: linear-gradient(135deg, #1a237e, #4a148c);
          border-radius: 8px;
          text-align: center;
          font-size: 0.85rem;
          animation: pulse 1s infinite alternate;
        `;
        banner.innerHTML = '🎉 <strong>Entkommen!</strong> 🎉';
        hud.appendChild( banner );
      }

      // ─── Drag-and-Drop target setup (called externally) ──────────────────

      /**
       * Makes an HTML element an item drop target.
       * Puzzle components can call this on their element to accept dragged items.
       *
       * @param {Element} target_el - the element to make droppable
       * @param {string} accepted_item_id - which item id this target accepts
       * @param {Function} on_drop - callback( item ) when correct item dropped
       */
      this.makeDropTarget = ( target_el, accepted_item_id, on_drop ) => {
        target_el.setAttribute( 'data-accepts-item', accepted_item_id );
        target_el.addEventListener( 'dragover', e => {
          const dragged_id = e.dataTransfer.types.includes( 'item_id' );
          if ( dragged_id ) {
            e.preventDefault();
            target_el.style.outline = '2px solid #b39ddb';
          }
        });
        target_el.addEventListener( 'dragleave', () => {
          target_el.style.outline = '';
        });
        target_el.addEventListener( 'drop', e => {
          e.preventDefault();
          target_el.style.outline = '';
          const item_data = e.dataTransfer.getData( 'item_data' );
          if ( item_data ) {
            const item = JSON.parse( item_data );
            if ( item.id === accepted_item_id ) {
              on_drop && on_drop( item );
              self.onuse && self.onuse( item, target_el );
            }
          }
        });
      };

      /**
       * Returns current inventory items.
       * @returns {Object[]}
       */
      this.getValue = () => {
        const state = self.logic ? self.logic.getValue() : null;
        return state ? state.inventory : [];
      };

    }
  };

  let b="ccm."+component.name+(component.version?"-"+component.version.join("."):"")+".js";if(window.ccm&&null===window.ccm.files[b])return window.ccm.files[b]=component;(b=window.ccm&&window.ccm.components[component.name])&&b.ccm&&(component.ccm=b.ccm);"string"===typeof component.ccm&&(component.ccm={url:component.ccm});let c=(component.ccm.url.match(/(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)/)||[""])[0];if(window.ccm&&window.ccm[c])window.ccm[c].component(component);else{var a=document.createElement("script");document.head.appendChild(a);component.ccm.integrity&&a.setAttribute("integrity",component.ccm.integrity);component.ccm.crossorigin&&a.setAttribute("crossorigin",component.ccm.crossorigin);a.onload=function(){window.ccm[c].component(component);document.head.removeChild(a)};a.src=component.ccm.url}
})();
