/**
 * @overview ccmjs-based web component for escape room game logic
 * @author
 * @license MIT License
 * @version 1.0.0
 *
 * This is the "invisible engine" of the escape room system.
 * It manages the global game state and coordinates communication
 * between isolated CCM component instances (puzzles, inventory, UI).
 *
 * Architecture:
 *  - Owns a reactive state object (puzzles solved, inventory items, locked rooms)
 *  - Puzzle components call their onfinish → escape_logic intercepts it
 *  - escape_logic updates state and notifies all registered subscribers
 *  - Inventory and UI components subscribe to state changes
 */

( () => {

  const component = {

    name: 'escape_logic',

    ccm: 'https://ccmjs.github.io/ccm/versions/ccm-27.5.0.min.js',

    config: {
      "helper": [ "ccm.load", "https://ccmjs.github.io/akless-components/modules/versions/helper-7.0.0.mjs" ],

      /**
       * The full escape room definition.
       * Rooms contain puzzles; puzzles have rewards and unlock conditions.
       *
       * Example:
       * {
       *   "title": "Science Lab",
       *   "start_room": "room1",
       *   "rooms": [
       *     {
       *       "id": "room1",
       *       "title": "The Lab",
       *       "background": "lab.jpg",
       *       "puzzles": [
       *         {
       *           "id": "quiz1",
       *           "type": "quiz",
       *           "title": "Chemistry Quiz",
       *           "component": "https://ccmjs.github.io/akless-components/quiz/versions/ccm.quiz-4.3.0.js",
       *           "config": { "questions": [ ... ] },
       *           "reward": { "id": "key1", "name": "Lab Key", "icon": "🔑" },
       *           "required_score": 0.5,
       *           "unlocks": ["room2"]
       *         }
       *       ]
       *     }
       *   ]
       * }
       */
      "escape_room": {
        "title": "Demo Escape Room",
        "start_room": "room1",
        "rooms": [
          {
            "id": "room1",
            "title": "Room 1",
            "puzzles": []
          }
        ]
      },

      /**
       * Optional: called whenever state changes.
       * Receives (instance, event_type, event_data)
       * event_type: 'puzzle_solved' | 'puzzle_failed' | 'item_added' | 'room_unlocked' | 'game_won'
       */
      // "onstatechange": ( instance, type, data ) => console.log( type, data ),

      /**
       * Optional: called when the game is completed (all rooms escaped).
       */
      // "onfinish": ( instance, results ) => console.log( 'Game finished!', results )
    },

    Instance: function () {

      let $;
      const self = this;

      /**
       * Central game state.
       * All other components read from this object via subscribe() or getValue().
       * @type {Object}
       */
      let state = {
        current_room: null,
        solved_puzzles: {},   // { puzzle_id: { score, timestamp, reward } }
        inventory: [],        // [ { id, name, icon, from_puzzle_id } ]
        unlocked_rooms: [],   // [ room_id, ... ]
        game_started_at: null,
        game_finished_at: null,
        finished: false
      };

      /**
       * Registered subscriber callbacks (e.g. from inventory, HUD components).
       * @type {Function[]}
       */
      const subscribers = [];

      /**
       * Lookup map: puzzle_id → puzzle definition from config
       * Built during init for fast access.
       * @type {Object}
       */
      const puzzle_map = {};

      // ─── Lifecycle ──────────────────────────────────────────────────────────

      this.init = async () => {
        $ = Object.assign( {}, this.ccm.helper, this.helper );

        // Build fast lookup for all puzzles across all rooms
        if ( self.escape_room && self.escape_room.rooms ) {
          self.escape_room.rooms.forEach( room => {
            if ( room.puzzles ) {
              room.puzzles.forEach( puzzle => {
                // korrigiert: doppelte Kennungen melden statt still überschreiben
                if ( puzzle_map[ puzzle.id ] ) console.warn( `[escape_logic] Duplicate puzzle id: "${puzzle.id}"` );
                puzzle_map[ puzzle.id ] = { ...puzzle, room_id: room.id }; // MIT CODE TESTEN
                // Warum nicht einfach puzzle.room_id = room.id?
                // Das würde das Rätsel in der Konfiguration selbst verändern.
              });
            }
          });
        }

        // korrigiert: Verweise auf nicht vorhandene Räume melden (QA6)
        const room_ids = getRooms().map( room => room.id );
        Object.values( puzzle_map ).forEach( puzzle => {
          ( puzzle.unlocks || [] ).forEach( room_id => {
            if ( !room_ids.includes( room_id ) ) console.warn( `[escape_logic] Puzzle "${puzzle.id}" unlocks unknown room "${room_id}"` );
          });
        });
      };

      this.ready = async () => {
        // Initialize state with starting room and unlock it
        if ( self.escape_room ) {
          // korrigiert: vorher TypeError, wenn weder start_room noch rooms angegeben waren
          const rooms = getRooms();
          if ( !rooms.length ) console.warn( '[escape_logic] The escape room has no rooms.' );
          state.current_room = self.escape_room.start_room || ( rooms[0] && rooms[0].id ) || null;
          if ( state.current_room && !rooms.some( room => room.id === state.current_room ) )
            console.warn( `[escape_logic] start_room "${state.current_room}" does not exist.` );
          state.unlocked_rooms = state.current_room ? [ state.current_room ] : [];
          state.game_started_at = Date.now();
        }
      };

      /** korrigiert: Räume sicher auslesen, auch wenn rooms fehlt */
      function getRooms() {
        return self.escape_room && Array.isArray( self.escape_room.rooms ) ? self.escape_room.rooms : [];
      }
/*      function getRooms() {
        return this.escape_room.rooms;
      }*/
      getRooms();

      // escape_logic has no visual output — it's an invisible engine
      this.start = async () => {};

      // ─── Public API ─────────────────────────────────────────────────────────

      /**
       * Subscribe to state changes.
       * The callback is called with (new_state, event_type, event_data) on every change.
       * Called immediately with current state upon subscription.
       *
       * @param {Function} callback - ( state, event_type, event_data ) => void
       * @returns {Function} unsubscribe function
       *
       * @example
       * const unsub = logic.subscribe( (state, type, data) => {
       *   if ( type === 'item_added' ) renderInventory( state.inventory );
       * });
       */
      this.subscribe = ( callback ) => {
        subscribers.push( callback );
        // Immediately notify the new subscriber with current state
        // korrigiert: Fehler beim Erstaufruf abfangen wie bei allen anderen Benachrichtigungen
        try { callback( $.clone( state ), 'init', null ); }
        catch (e) { console.error( '[escape_logic] Subscriber error:', e ); }
        // Return unsubscribe function
        return () => {
          const idx = subscribers.indexOf( callback );
          if ( idx > -1 ) subscribers.splice( idx, 1 );
        };
      };

      /**
       * Returns an onfinish handler for a specific puzzle.
       * Inject this as the onfinish config of any CCM puzzle component.
       *
       * Usage in escape_builder config:
       *   puzzle_config.onfinish = logic.createPuzzleHandler('quiz1');
       *
       * @param {string} puzzle_id - must match a puzzle id in the escape_room config
       * @returns {Function} onfinish callback compatible with quiz, cloze, etc.
       */
      this.createPuzzleHandler = ( puzzle_id ) => {
        return ( results ) => {
          handlePuzzleFinish( puzzle_id, results );
        };
      };

      /**
       * Returns current game state (deep clone, safe to read).
       * @returns {Object}
       */
      this.getValue = () => $.clone( state );

      /**
       * Returns the puzzle definition for a given puzzle_id.
       * @param {string} puzzle_id
       * @returns {Object|null}
       */
      this.getPuzzle = ( puzzle_id ) => puzzle_map[ puzzle_id ] ? $.clone( puzzle_map[ puzzle_id ] ) : null;  // korrigiert: Kopie statt Referenz

      /**
       * Returns all puzzles in a given room.
       * @param {string} room_id
       * @returns {Object[]}
       */
      this.getPuzzlesForRoom = ( room_id ) => {
        const room = getRooms().find( r => r.id === room_id );
        return room ? $.clone( room.puzzles || [] ) : [];  // korrigiert: Kopie statt Referenz, kein Fehler ohne rooms
      };

      /**
       * Returns the full escape room definition.
       * @returns {Object}
       */
      this.getEscapeRoom = () => $.clone( self.escape_room );

      /**
       * Checks whether a puzzle has been solved.
       * @param {string} puzzle_id
       * @returns {boolean}
       */
      this.isSolved = ( puzzle_id ) => !!state.solved_puzzles[ puzzle_id ];

      /**
       * Checks whether a room is unlocked.
       * @param {string} room_id
       * @returns {boolean}
       */
      this.isUnlocked = ( room_id ) => state.unlocked_rooms.includes( room_id );

      /**
       * Navigates to a different room (if unlocked).
       * @param {string} room_id
       * @returns {boolean} true if navigation succeeded
       */
      this.navigateTo = ( room_id ) => {
        if ( !self.isUnlocked( room_id ) ) return false;
        state.current_room = room_id;
        notifySubscribers( 'room_changed', { room_id } );
        return true;
      };

      // ─── Internal Logic ─────────────────────────────────────────────────────

      /**
       * Core logic: called when any puzzle's onfinish fires.
       * Evaluates the result, updates state, triggers side effects.
       *
       * @param {string} puzzle_id
       * @param {Object} results - the raw results from the CCM component (quiz, cloze, etc.)
       */
      function handlePuzzleFinish( puzzle_id, results ) {

        // Already solved? No double-processing
        if ( state.solved_puzzles[ puzzle_id ] ) return;

        const puzzle_def = puzzle_map[ puzzle_id ];
        if ( !puzzle_def ) {
          console.warn( `[escape_logic] Unknown puzzle id: "${puzzle_id}"` );
          return;
        }

        // ── Evaluate score ───────────────────────────────────────────────────
        // Works with quiz (results.correct / results.total) and
        // cloze (results.details) and custom components (results.solved)
        let score = 0;
        let solved = false;
        // korrigiert: required_score 0 ist ein gültiger Wert (vorher machte "|| 0.5" daraus 0.5)
        const threshold = typeof puzzle_def.required_score === 'number' ? puzzle_def.required_score : 0.5;

        if ( results ) {
          if ( typeof results.solved === 'boolean' ) {
            // Custom component: explicit solved flag
            solved = results.solved;
            score = solved ? 1 : 0;
          } else if ( results.total && results.total > 0 ) {
            // Quiz-style: correct / total
            score = results.correct / results.total;
            solved = score >= threshold;
          } else if ( results.details ) {
            // Cloze-style
            const correct = Object.values( results.details ).filter( d => d.correct ).length;
            const total = Object.keys( results.details ).length;
            score = total > 0 ? correct / total : 0;
            solved = score >= threshold;
          } else {
            // Fallback: any completion counts
            solved = true;
            score = 1;
          }
        }

        const event_data = { puzzle_id, score, solved, results, timestamp: Date.now() };

        if ( solved ) {
          // ── Mark as solved ───────────────────────────────────────────────
          state.solved_puzzles[ puzzle_id ] = {
            score,
            timestamp: Date.now(),
            reward: puzzle_def.reward || null
          };

          notifySubscribers( 'puzzle_solved', event_data );

          // ── Grant reward (add to inventory) ──────────────────────────────
          if ( puzzle_def.reward ) {
            const item = Object.assign( {}, puzzle_def.reward, { from_puzzle_id: puzzle_id } );
            state.inventory.push( item );
            notifySubscribers( 'item_added', { item } );
          }

          // ── Unlock rooms ─────────────────────────────────────────────────
          if ( puzzle_def.unlocks && puzzle_def.unlocks.length ) {
            puzzle_def.unlocks.forEach( room_id => {
              if ( !state.unlocked_rooms.includes( room_id ) ) {
                state.unlocked_rooms.push( room_id );
                notifySubscribers( 'room_unlocked', { room_id } );
              }
            });
          }

          // ── Check win condition ───────────────────────────────────────────
          checkWinCondition();

        } else {
          notifySubscribers( 'puzzle_failed', event_data );
        }
        // korrigiert: onstatechange wird jetzt in notifySubscribers für jede Zustandsänderung aufgerufen
      }

      /**
       * Checks whether all puzzles in all rooms are solved → game won.
       */
      function checkWinCondition() {
        const all_puzzles = Object.values( puzzle_map );
        const all_solved = all_puzzles.every( p => state.solved_puzzles[ p.id ] );
        if ( all_solved && !state.finished ) {
          state.finished = true;
          state.game_finished_at = Date.now();
          notifySubscribers( 'game_won', {
            duration_ms: state.game_finished_at - state.game_started_at,
            inventory: state.inventory
          });
          // korrigiert: Fehler in der Funktion der einbettenden Seite abfangen
          if ( self.onfinish ) {
            try { self.onfinish( self, self.getValue() ); }
            catch (e) { console.error( '[escape_logic] onfinish error:', e ); }
          }
        }
      }

      /**
       * Sends current state to all subscribers.
       * @param {string} event_type
       * @param {Object} event_data
       */
      function notifySubscribers( event_type, event_data ) {
        // korrigiert: jeder Beobachter erhält eigene Kopien von Zustand und Ereignisdaten,
        // vorher teilten sich alle eine Kopie und die Ereignisdaten waren Referenzen auf den Zustand
        subscribers.slice().forEach( cb => {
          try { cb( $.clone( state ), event_type, $.clone( event_data ) ); }
          catch (e) { console.error( '[escape_logic] Subscriber error:', e ); }
        });
        // korrigiert: Funktion der einbettenden Seite bei jeder Zustandsänderung, geschützt
        if ( self.onstatechange ) {
          try { self.onstatechange( self, event_type, $.clone( event_data ) ); }
          catch (e) { console.error( '[escape_logic] onstatechange error:', e ); }
        }
      }

    }
  };

  let b="ccm."+component.name+(component.version?"-"+component.version.join("."):"")+".js";if(window.ccm&&null===window.ccm.files[b])return window.ccm.files[b]=component;(b=window.ccm&&window.ccm.components[component.name])&&b.ccm&&(component.ccm=b.ccm);"string"===typeof component.ccm&&(component.ccm={url:component.ccm});let c=(component.ccm.url.match(/(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)/)||[""])[0];if(window.ccm&&window.ccm[c])window.ccm[c].component(component);else{var a=document.createElement("script");document.head.appendChild(a);component.ccm.integrity&&a.setAttribute("integrity",component.ccm.integrity);component.ccm.crossorigin&&a.setAttribute("crossorigin",component.ccm.crossorigin);a.onload=function(){window.ccm[c].component(component);document.head.removeChild(a)};a.src=component.ccm.url}
})();
