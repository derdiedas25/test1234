/**
 * @overview ccmjs-based web component for building escape rooms (No-Code Editor)
 * @author
 * @license MIT License
 * @version 1.0.0
 *
 * The "Masterpiece": A visual editor that lets teachers compose an escape room
 * by configuring rooms and puzzles without writing code.
 *
 * Output JSON structure (compatible with escape_logic config):
 * {
 *   "title": "...",
 *   "start_room": "room1",
 *   "rooms": [
 *     {
 *       "id": "room1",
 *       "title": "...",
 *       "puzzles": [
 *         {
 *           "id": "...",
 *           "type": "quiz" | "puzzle_lock",
 *           "title": "...",
 *           "component": "...",
 *           "config": { ... },
 *           "reward": { "id": "...", "name": "...", "icon": "..." },
 *           "required_score": 0.5,
 *           "unlocks": [ "room_id", ... ]
 *         }
 *       ]
 *     }
 *   ]
 * }
 *
 * The builder follows the same pattern as ccm.kanban_board_builder.js:
 *   - this.render() updates the view from state
 *   - this.getValue() returns the current config JSON
 *   - onfinish is triggered on submit
 */

( () => {

  const component = {

    name: 'escape_builder',

    ccm: 'https://ccmjs.github.io/ccm/versions/ccm-27.5.0.min.js',

    config: {
      "css": [ "ccm.load",
        "https://ccmjs.github.io/akless-components/libs/bootstrap-4/css/bootstrap.min.css"
      ],
      "helper": [ "ccm.load", "https://ccmjs.github.io/akless-components/modules/versions/helper-7.0.0.mjs" ],

      /**
       * Optional: an existing escape room (same JSON as the output) to open for editing.
       */
      // "escape_room": { "title": "...", "start_room": "...", "rooms": [ ... ] },

      /**
       * Optional: load an existing escape room config from a datastore (takes precedence over escape_room).
       * "data": { "store": [ "ccm.store" ], "key": "my_room" }
       */
      // "data": {},

      /**
       * Available puzzle types that teachers can add.
       * Extend this list to support more CCM components.
       */
      "puzzle_types": [
        {
          "type": "quiz",
          "label": "📝 Multiple-Choice-Quiz",
          "component": "https://ccmjs.github.io/akless-components/quiz/versions/ccm.quiz-4.3.0.js",
          "default_config": {
            "questions": [
              {
                "text": "Deine Frage?",
                "input": "radio",
                "answers": [
                  { "text": "Antwort A", "correct": true },
                  { "text": "Antwort B" }
                ]
              }
            ],
            "feedback": true,
            "progress_bar": true,
            "placeholder": {
              "prefix": "Frage",
              "cancel": "Abbrechen",
              "prev": "Zurück",
              "submit": "Prüfen",
              "next": "Weiter",
              "correct": "Richtige Lösung: ",
              "finish": "Fertig"
            }
          }
        },
        {
          "type": "puzzle_lock",
          "label": "🔒 Zahlenschloss",
          "component": "./ccm.puzzle_lock.js",
          "default_config": {
            "solution": [ 0, 0, 0 ],
            "description": "Finde den geheimen Code …",
            "hint": ""
          }
        },


      ],

      /**
       * Available reward icons for puzzle rewards.
       */
      "reward_icons": [
        { "icon": "🔑", "name": "Schlüssel" },
        { "icon": "📜", "name": "Schriftrolle" },
        { "icon": "💎", "name": "Diamant" },
        { "icon": "🗝️", "name": "Alter Schlüssel" },
        { "icon": "📦", "name": "Kiste" },
        { "icon": "🔮", "name": "Kristall" },
        { "icon": "⚗️ ", "name": "Kolben" },
        { "icon": "🧩", "name": "Puzzleteil" }
      ],

      "submit": "💾 Escape-Room speichern",
      "preview": "👁 JSON anzeigen",

      /**
       * Called on submit.
       * Receives the full escape_room config object.
       */
      // "onfinish": ( instance, config ) => console.log( config )

      /**
       * Optional second button, e.g. to publish the room for students.
       * "onshare" receives ( instance, config ) like onfinish.
       */
      // "share": "🔗 Für Schüler freigeben",
      // "onshare": ( instance, config ) => console.log( config )
    },

    Instance: function () {

      let $;
      const self = this;

      /** Shadow root — created once in start(), reused on re-renders */
      let shadow;

      /**
       * The escape room configuration being built.
       * This is the working state of the builder.
       * @type {Object}
       */
      let escape_room = {
        title: "Mein Escape-Room",
        start_room: "",
        rooms: []
      };

      /** Puzzle ids whose config textarea currently holds invalid JSON */
      const invalid_configs = new Set();

      /** Puzzle ids whose config <details> is open, so re-renders keep it open */
      const open_configs = new Set();

      // ─── Lifecycle ──────────────────────────────────────────────────────────

      this.init = async () => {
        $ = Object.assign( {}, this.ccm.helper, this.helper );
      };

      this.ready = async () => {
        if ( self.escape_room ) escape_room = $.clone( self.escape_room );
        // If existing data is provided, load it
        if ( self.data ) {
          const loaded = await $.dataset( self.data );
          if ( loaded && Object.keys( loaded ).length ) {
            escape_room = loaded;
          }
        }
        // Ensure we have at least one room to start with
        if ( !escape_room.rooms || !escape_room.rooms.length ) {
          escape_room.rooms = [ createRoom( 'Raum 1' ) ];
          escape_room.start_room = escape_room.rooms[0].id;
        }
      };

      this.start = async () => {
        // Create shadow once; CSS is injected on every render() call
        shadow = self.element.attachShadow( { mode: 'open' } );
        self.render();
      };

      // ─── Main Render ─────────────────────────────────────────────────────────

      /**
       * Full re-render of the builder UI from escape_room state.
       * Pattern from kanban_board_builder: always re-render from state.
       */
      this.render = () => {
        shadow.innerHTML = '';
        // textareas are rebuilt from the last valid config, so nothing is invalid after a render
        invalid_configs.clear();

        // CSS lives inside shadow — no leakage to the host page.
        // Consumers can theme via CSS custom properties on the host element:
        //   ccm-escape-builder { --eb-primary: #ff0000; --eb-bg: #fff; }
        const style = document.createElement( 'style' );
        style.textContent = `
          *, *::before, *::after { box-sizing: border-box; }
          .eb-wrapper { font-family: 'Segoe UI', sans-serif; max-width: var(--eb-max-width, 860px); margin: 0 auto; padding: 16px; color: var(--eb-text, #222); }
          .eb-header { background: #f8f0ff; border: 1px solid #d0b8f0; border-radius: 10px; padding: 16px; margin-bottom: 20px; }
          .eb-title { margin: 0 0 12px; color: var(--eb-primary, #4a148c); font-size: 1.3rem; }
          .eb-room-panel { background: var(--eb-bg, #fff); border: 2px solid #d0b8f0; border-radius: 12px; padding: 16px; margin-bottom: 20px; box-shadow: 0 2px 8px rgba(100,50,160,0.08); }
          .eb-room-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; gap: 10px; flex-wrap: wrap; }
          .eb-room-icon { font-size: 1.4rem; }
          .eb-puzzle-card { background: #fafafa; border: 1px solid #e0d0f0; border-radius: 8px; padding: 14px; margin-bottom: 12px; }
          .eb-puzzle-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
          .eb-puzzle-type-badge { background: var(--eb-primary, #4a148c); color: #fff; border-radius: 4px; padding: 2px 8px; font-size: 0.78rem; }
          .eb-puzzles-list { margin-bottom: 12px; }
          .eb-add-puzzle-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding-top: 8px; border-top: 1px solid #e0d0f0; }
          .eb-field-row { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; }
          .eb-label { font-size: 0.78rem; font-weight: 600; color: #666; text-transform: uppercase; letter-spacing: 0.05em; }
          .eb-input { border: 1px solid #ccc; border-radius: 6px; padding: 6px 10px; font-size: 0.9rem; width: 100%; }
          .eb-input:focus { outline: none; border-color: var(--eb-accent, #7c5cbf); box-shadow: 0 0 0 2px rgba(124,92,191,0.2); }
          .eb-input-inline { flex: 1; font-weight: bold; }
          .eb-select { border: 1px solid #ccc; border-radius: 6px; padding: 6px 10px; font-size: 0.9rem; background: #fff; }
          .eb-select:focus { outline: none; border-color: var(--eb-accent, #7c5cbf); }
          .eb-textarea { width: 100%; border: 1px solid #ccc; border-radius: 6px; padding: 8px; font-family: 'Courier New', monospace; font-size: 0.82rem; resize: vertical; }
          .eb-textarea:focus { outline: none; border-color: var(--eb-accent, #7c5cbf); }
          .eb-reward-row { display: flex; gap: 8px; }
          .eb-reward-row .eb-select { flex: 0 0 auto; }
          .eb-reward-row .eb-input { flex: 1; }
          .eb-unlocks-row { display: flex; flex-wrap: wrap; gap: 10px; }
          .eb-checkbox-label { display: flex; align-items: center; gap: 4px; font-size: 0.88rem; cursor: pointer; }
          .eb-config-details { margin-top: 8px; }
          .eb-config-summary { cursor: pointer; font-size: 0.82rem; color: var(--eb-accent, #7c5cbf); user-select: none; padding: 4px 0; }
          .eb-badge { border-radius: 4px; padding: 2px 7px; font-size: 0.75rem; font-weight: bold; }
          .eb-badge-start { background: #e8f5e9; color: #2e7d32; border: 1px solid #a5d6a7; }
          .eb-btn { border: none; border-radius: 6px; padding: 7px 14px; font-size: 0.88rem; cursor: pointer; transition: opacity 0.15s; font-weight: 500; font-family: inherit; }
          .eb-btn:disabled { opacity: 0.4; cursor: not-allowed; }
          .eb-btn:hover:not(:disabled) { opacity: 0.85; }
          .eb-btn-primary { background: var(--eb-accent, #7c5cbf); color: #fff; }
          .eb-btn-outline { background: transparent; border: 2px solid var(--eb-accent, #7c5cbf); color: var(--eb-accent, #7c5cbf); }
          .eb-btn-danger { background: #fee2e2; color: #b91c1c; }
          .eb-btn-ghost { background: transparent; color: var(--eb-accent, #7c5cbf); text-decoration: underline; padding: 4px 8px; font-size: 0.8rem; }
          .eb-btn-xs { padding: 3px 8px; font-size: 0.78rem; }
          .eb-footer { display: flex; gap: 12px; justify-content: flex-end; margin-top: 16px; padding-top: 16px; border-top: 2px solid #e0d0f0; flex-wrap: wrap; }
          .eb-warning { background: #fff8e1; border: 1px solid #ffcc80; color: #8a5300; border-radius: 6px; padding: 6px 10px; font-size: 0.85rem; margin-bottom: 12px; }
          .eb-save-error { flex-basis: 100%; text-align: right; color: #b91c1c; font-size: 0.85rem; }
        `;
        shadow.appendChild( style );

        const wrapper = document.createElement( 'div' );
        wrapper.className = 'eb-wrapper';

        // ── Header ─────────────────────────────────────────────────────────
        wrapper.appendChild( renderHeader() );

        // ── Rooms List ─────────────────────────────────────────────────────
        const rooms_section = document.createElement( 'div' );
        rooms_section.className = 'eb-rooms';

        escape_room.rooms.forEach( ( room, room_index ) => {
          rooms_section.appendChild( renderRoom( room, room_index ) );
        });

        wrapper.appendChild( rooms_section );

        // ── Add Room Button ────────────────────────────────────────────────
        const add_room_btn = document.createElement( 'button' );
        add_room_btn.className = 'eb-btn eb-btn-outline';
        add_room_btn.textContent = '+ Raum hinzufügen';
        add_room_btn.addEventListener( 'click', () => {
          escape_room.rooms.push( createRoom( `Raum ${ escape_room.rooms.length + 1 }` ) );
          self.render();
        });
        wrapper.appendChild( add_room_btn );

        // ── Footer ─────────────────────────────────────────────────────────
        wrapper.appendChild( renderFooter() );

        shadow.appendChild( wrapper );
        const width = self.element.getBoundingClientRect().width;
        if (width < 400) wrapper.style.fontSize = '0.85rem';
      };

      // ─── Header ──────────────────────────────────────────────────────────

      function renderHeader() {
        const header = document.createElement( 'div' );
        header.className = 'eb-header';

        header.innerHTML = `
          <h4 class="eb-title">🚪 Escape-Room-Editor</h4>
          <div class="eb-field-row">
            <label class="eb-label">Titel des Escape-Rooms</label>
            <input class="eb-input" id="er-title" type="text"
              placeholder="z. B. Flucht aus dem Chemielabor"
              value="${ esc( escape_room.title ) }">
          </div>
        `;

        header.querySelector( '#er-title' ).addEventListener( 'input', e => {
          escape_room.title = e.target.value;
        });

        return header;
      }

      // ─── Room Panel ───────────────────────────────────────────────────────

      function renderRoom( room, room_index ) {
        const panel = document.createElement( 'div' );
        panel.className = 'eb-room-panel';
        panel.dataset.roomId = room.id;

        // Room header
        const room_header = document.createElement( 'div' );
        room_header.className = 'eb-room-header';
        room_header.innerHTML = `
          <div style="display:flex; align-items:center; gap:10px; flex:1;">
            <span class="eb-room-icon">🚪</span>
            <input class="eb-input eb-input-inline" type="text"
              value="${ esc( room.title ) }"
              placeholder="Name des Raums">
            ${ escape_room.start_room === room.id
              ? '<span class="eb-badge eb-badge-start">START</span>'
              : `<button class="eb-btn eb-btn-xs eb-btn-ghost set-start-btn" data-room="${ room.id }">Als Start-Raum festlegen</button>`
            }
          </div>
          <button class="eb-btn eb-btn-xs eb-btn-danger delete-room-btn" data-index="${ room_index }"
            ${ escape_room.rooms.length <= 1 ? 'disabled' : '' }>
            🗑 Raum entfernen
          </button>
        `;

        // Room title change
        room_header.querySelector( '.eb-input-inline' ).addEventListener( 'input', e => {
          room.title = e.target.value;
        });

        // Set as start room
        const set_start = room_header.querySelector( '.set-start-btn' );
        if ( set_start ) {
          set_start.addEventListener( 'click', () => {
            escape_room.start_room = room.id;
            self.render();
          });
        }

        // Delete room
        room_header.querySelector( '.delete-room-btn' ).addEventListener( 'click', () => {
          if ( escape_room.rooms.length <= 1 ) return;
          escape_room.rooms.splice( room_index, 1 );
          if ( escape_room.start_room === room.id ) {
            escape_room.start_room = escape_room.rooms[0].id;
          }
          self.render();
        });

        panel.appendChild( room_header );

        const reachable = escape_room.start_room === room.id || escape_room.rooms.some( r =>
          ( r.puzzles || [] ).some( p => ( p.unlocks || [] ).includes( room.id ) )
        );
        if ( !reachable ) {
          const warning = document.createElement( 'div' );
          warning.className = 'eb-warning';
          warning.textContent = '⚠ Kein Rätsel schaltet diesen Raum frei – im Spiel ist er nicht erreichbar. ' +
            'Wähle bei einem Rätsel in einem anderen Raum unter „Schaltet Räume frei“ diesen Raum aus.';
          panel.appendChild( warning );
        }

        // Puzzles list
        const puzzles_list = document.createElement( 'div' );
        puzzles_list.className = 'eb-puzzles-list';

        ( room.puzzles || [] ).forEach( ( puzzle, puzzle_index ) => {
          puzzles_list.appendChild( renderPuzzle( puzzle, puzzle_index, room ) );
        });

        panel.appendChild( puzzles_list );

        // Add puzzle button + dropdown
        const add_puzzle_row = document.createElement( 'div' );
        add_puzzle_row.className = 'eb-add-puzzle-row';

        const puzzle_select = document.createElement( 'select' );
        puzzle_select.className = 'eb-select';
        puzzle_select.innerHTML = `<option value="">— Rätseltyp wählen —</option>` +
          self.puzzle_types.map( pt =>
            `<option value="${ pt.type }">${ pt.label }</option>`
          ).join('');

        const add_puzzle_btn = document.createElement( 'button' );
        add_puzzle_btn.className = 'eb-btn eb-btn-primary';
        add_puzzle_btn.textContent = '+ Rätsel hinzufügen';
        add_puzzle_btn.addEventListener( 'click', () => {
          const type = puzzle_select.value;
          if ( !type ) return;
          const puzzle_def = self.puzzle_types.find( pt => pt.type === type );
          if ( !puzzle_def ) return;

          if ( !room.puzzles ) room.puzzles = [];
          room.puzzles.push( createPuzzle( puzzle_def, room ) );
          self.render();
        });

        add_puzzle_row.appendChild( puzzle_select );
        add_puzzle_row.appendChild( add_puzzle_btn );
        panel.appendChild( add_puzzle_row );

        return panel;
      }

      // ─── Puzzle Card ──────────────────────────────────────────────────────

      function renderPuzzle( puzzle, puzzle_index, room ) {
        const card = document.createElement( 'div' );
        card.className = 'eb-puzzle-card';

        const puzzle_def = self.puzzle_types.find( pt => pt.type === puzzle.type );
        const type_label = puzzle_def ? puzzle_def.label : puzzle.type;

        card.innerHTML = `
          <div class="eb-puzzle-header">
            <span class="eb-puzzle-type-badge">${ type_label }</span>
            <button class="eb-btn eb-btn-xs eb-btn-danger delete-puzzle-btn">✕</button>
          </div>

          <div class="eb-field-row">
            <label class="eb-label">Titel des Rätsels</label>
            <input class="eb-input puzzle-title-input" type="text"
              value="${ esc( puzzle.title || '' ) }"
              placeholder="z. B. Das Chemie-Rätsel">
          </div>

          <div class="eb-field-row">
            <label class="eb-label">Benötigter Anteil richtiger Antworten (0–1)</label>
            <input class="eb-input puzzle-score-input" type="number"
              min="0" max="1" step="0.1"
              value="${ puzzle.required_score !== undefined ? puzzle.required_score : 0.5 }">
          </div>

          <div class="eb-field-row">
            <label class="eb-label">Belohnung (Gegenstand)</label>
            <div class="eb-reward-row">
              <select class="eb-select reward-icon-select">
                <option value="">— Keine Belohnung —</option>
                ${ puzzle.reward && puzzle.reward.icon && !self.reward_icons.some( r => r.icon === puzzle.reward.icon )
                  ? `<option value="${ esc( puzzle.reward.icon ) }" selected>${ esc( puzzle.reward.icon ) }</option>` : '' }
                ${ self.reward_icons.map( r =>
                  `<option value="${ r.icon }" ${ puzzle.reward && puzzle.reward.icon === r.icon ? 'selected' : '' }>
                    ${ r.icon } ${ r.name }
                  </option>`
                ).join('') }
              </select>
              <input class="eb-input reward-name-input" type="text"
                placeholder="Name des Gegenstands (z. B. Laborschlüssel)"
                value="${ esc( puzzle.reward ? puzzle.reward.name : '' ) }">
            </div>
          </div>

          <div class="eb-field-row">
            <label class="eb-label">Schaltet Räume frei</label>
            <div class="eb-unlocks-row">
              ${ escape_room.rooms
                  .filter( r => r.id !== room.id )
                  .map( r => `
                    <label class="eb-checkbox-label">
                      <input type="checkbox" class="unlock-check" value="${ r.id }"
                        ${ puzzle.unlocks && puzzle.unlocks.includes( r.id ) ? 'checked' : '' }>
                      ${ esc( r.title || r.id ) }
                    </label>
                  `).join('') }
              ${ escape_room.rooms.filter( r => r.id !== room.id ).length === 0
                ? '<span style="color:#888;font-size:0.8rem">Lege zuerst weitere Räume an</span>' : '' }
            </div>
          </div>

          <details class="eb-config-details" ${ open_configs.has( puzzle.id ) ? 'open' : '' }>
            <summary class="eb-config-summary">⚙ Rätselinhalt (JSON)</summary>
            <textarea class="eb-textarea puzzle-config-json" rows="6">${ JSON.stringify( puzzle.config || {}, null, 2 ) }</textarea>
            <div class="eb-config-error" style="color:#ff6b6b;font-size:0.8rem;display:none"></div>
          </details>
        `;

        // ── Event Listeners ──────────────────────────────────────────────
        card.querySelector( '.delete-puzzle-btn' ).addEventListener( 'click', () => {
          room.puzzles.splice( puzzle_index, 1 );
          self.render();
        });

        card.querySelector( '.puzzle-title-input' ).addEventListener( 'input', e => {
          puzzle.title = e.target.value;
        });

        card.querySelector( '.puzzle-score-input' ).addEventListener( 'input', e => {
          puzzle.required_score = parseFloat( e.target.value ) || 0.5;
        });

        card.querySelector( '.reward-icon-select' ).addEventListener( 'change', e => {
          if ( !e.target.value ) { puzzle.reward = null; return; }
          if ( !puzzle.reward ) puzzle.reward = { id: puzzle.id + '_reward' };
          puzzle.reward.icon = e.target.value;
        });

        card.querySelector( '.reward-name-input' ).addEventListener( 'input', e => {
          if ( !puzzle.reward ) puzzle.reward = { id: puzzle.id + '_reward', icon: '📦' };
          puzzle.reward.name = e.target.value;
        });

        card.querySelectorAll( '.unlock-check' ).forEach( checkbox => {
          checkbox.addEventListener( 'change', () => {
            puzzle.unlocks = [ ...card.querySelectorAll( '.unlock-check:checked' ) ]
              .map( cb => cb.value );
            self.render();  // updates the "room not reachable" warnings
          });
        });

        const config_details  = card.querySelector( '.eb-config-details' );
        config_details.addEventListener( 'toggle', () => {
          config_details.open ? open_configs.add( puzzle.id ) : open_configs.delete( puzzle.id );
        });

        const config_textarea = card.querySelector( '.puzzle-config-json' );
        const config_error    = card.querySelector( '.eb-config-error' );
        config_textarea.addEventListener( 'input', e => {
          try {
            puzzle.config = JSON.parse( e.target.value );
            invalid_configs.delete( puzzle.id );
            config_error.style.display = 'none';
          } catch (err) {
            invalid_configs.add( puzzle.id );
            config_error.textContent = '⚠ Ungültiges JSON: ' + err.message;
            config_error.style.display = 'block';
          }
        });

        return card;
      }

      // ─── Footer ───────────────────────────────────────────────────────────

      function renderFooter() {
        const footer = document.createElement( 'div' );
        footer.className = 'eb-footer';

        if ( self.preview ) {
          const preview_btn = document.createElement( 'button' );
          preview_btn.className = 'eb-btn eb-btn-outline';
          preview_btn.textContent = self.preview;
          preview_btn.addEventListener( 'click', () => {
            const config = self.getValue();
            const existing = shadow.querySelector( '#eb-json-preview' );
            if ( existing ) { existing.remove(); return; }
            const pre = document.createElement( 'pre' );
            pre.id = 'eb-json-preview';
            pre.style.cssText = `
              background: #1a1a2e; color: #b39ddb; padding: 16px;
              border-radius: 8px; font-size: 0.75rem; overflow: auto;
              max-height: 300px; margin-top: 10px; border: 1px solid #4a4a8a;
            `;
            pre.textContent = JSON.stringify( config, null, 2 );
            shadow.appendChild( pre );
          });
          footer.appendChild( preview_btn );
        }

        const save_error = document.createElement( 'div' );
        save_error.className = 'eb-save-error';

        /** Runs callback with the current config, unless a puzzle's JSON is invalid */
        const withValidConfig = callback => {
          if ( invalid_configs.size ) {
            const names = allPuzzles()
              .filter( p => invalid_configs.has( p.id ) )
              .map( p => `„${ p.title || p.type }“` );
            save_error.textContent = `⚠ Speichern nicht möglich: Der Rätselinhalt (JSON) von ${ names.join( ', ' ) } ist ungültig.`;
            return;
          }
          save_error.textContent = '';
          callback && callback( self, self.getValue() );
        };

        if ( self.share ) {
          const share_btn = document.createElement( 'button' );
          share_btn.className = 'eb-btn eb-btn-outline';
          share_btn.textContent = self.share;
          share_btn.addEventListener( 'click', () => withValidConfig( self.onshare ) );
          footer.appendChild( share_btn );
        }

        if ( self.submit ) {
          const submit_btn = document.createElement( 'button' );
          submit_btn.className = 'eb-btn eb-btn-primary';
          submit_btn.textContent = self.submit;
          submit_btn.addEventListener( 'click', () => withValidConfig( self.onfinish ) );
          footer.appendChild( submit_btn );
        }

        footer.appendChild( save_error );

        return footer;
      }

      // ─── Helpers ─────────────────────────────────────────────────────────

      function createRoom( title ) {
        return {
          id: 'room_' + $.generateKey(),
          title: title || 'Room',
          puzzles: []
        };
      }

      function createPuzzle( puzzle_def, room ) {
        return {
          id: 'puzzle_' + $.generateKey(),
          type: puzzle_def.type,
          title: '',
          component: puzzle_def.component,
          config: $.clone( puzzle_def.default_config || {} ),
          required_score: 0.5,
          reward: null,
          unlocks: []
        };
      }

      function allPuzzles() {
        return escape_room.rooms.flatMap( r => r.puzzles || [] );
      }

      /** Safe HTML escaping */
      function esc( str ) {
        return String( str || '' )
          .replace( /&/g, '&amp;' )
          .replace( /</g, '&lt;' )
          .replace( />/g, '&gt;' )
          .replace( /"/g, '&quot;' );
      }

      /**
       * Returns the current escape room configuration.
       * This output is directly usable as the escape_logic config.
       * @returns {Object}
       */
      this.getValue = () => {
        return JSON.parse( JSON.stringify( escape_room ) );
      };

    }
  };

  let b="ccm."+component.name+(component.version?"-"+component.version.join("."):"")+".js";if(window.ccm&&null===window.ccm.files[b])return window.ccm.files[b]=component;(b=window.ccm&&window.ccm.components[component.name])&&b.ccm&&(component.ccm=b.ccm);"string"===typeof component.ccm&&(component.ccm={url:component.ccm});let c=(component.ccm.url.match(/(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)/)||[""])[0];if(window.ccm&&window.ccm[c])window.ccm[c].component(component);else{var a=document.createElement("script");document.head.appendChild(a);component.ccm.integrity&&a.setAttribute("integrity",component.ccm.integrity);component.ccm.crossorigin&&a.setAttribute("crossorigin",component.ccm.crossorigin);a.onload=function(){window.ccm[c].component(component);document.head.removeChild(a)};a.src=component.ccm.url}
})();
