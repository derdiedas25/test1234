/**
 * @overview ccmjs-based web component that plays an escape room defined as JSON
 * @author
 * @license MIT License
 * @version 1.0.0
 *
 * Connects the authoring tool with the game: takes the JSON produced by
 * ccm.escape_builder.js (getValue() / onfinish) and turns it into a playable game.
 *   - creates a ccm.escape_logic.js instance with that JSON
 *   - renders one panel per room; locked rooms stay closed
 *   - starts every puzzle of an unlocked room with its own config and wires
 *     its onfinish to logic.createPuzzleHandler( puzzle.id )
 *   - opens further rooms as soon as the logic reports 'room_unlocked'
 *
 * Nothing about specific puzzle types is hardcoded here: any ccm component
 * whose onfinish reports a result can be used as a puzzle.
 */

( () => {

  const component = {

    name: 'escape_room',

    ccm: 'https://ccmjs.github.io/ccm/versions/ccm-27.5.0.min.js',

    config: {

      /**
       * The escape room definition (output of ccm.escape_builder.js).
       */
      "escape_room": { "title": "Escape Room", "start_room": "", "rooms": [] },

      /**
       * Game engine and inventory HUD as ccm component dependencies:
       * ccm resolves them before init(), the instance then creates a fresh
       * logic instance and starts the inventory on every start().
       */
      "logic": [ "ccm.component", "./ccm.escape_logic.js" ],
      "inventory": [ "ccm.component", "./ccm.inventory.js" ],

      /**
       * Styles, loaded by ccm directly into this instance's shadow root.
       */
      "css": [ "ccm.load", "./resources/escape_room.css" ],

      "texts": {
        "locked": "🔒 Noch verschlossen",
        "unlocked_by": "Wird freigeschaltet durch:",
        "unreachable": "Kein Rätsel schaltet diesen Raum frei.",
        "just_unlocked": "Freigeschaltet!",
        "solved": "✅ Gelöst",
        "failed": "Noch nicht genug richtige Antworten.",
        "retry": "↺ Rätsel neu starten",
        "untitled": "Rätsel",
        "empty_room": "Dieser Raum enthält noch keine Rätsel.",
        "load_error": "⚠ Dieses Rätsel konnte nicht geladen werden. Bitte die Komponenten-URL und den Rätselinhalt (JSON) im Editor prüfen.",
        "won": "🎉 Geschafft! Ihr seid in %s Sekunden entkommen."
      }

      /**
       * Called when all puzzles are solved. Receives ( instance, logic_state ).
       */
      // "onfinish": ( instance, results ) => console.log( results )
    },

    Instance: function () {

      const self = this;

      let logic;
      let wrapper;
      let rooms_el;
      const opened_rooms = new Set();

      this.start = async () => {
        const escape_room = clone( self.escape_room );
        opened_rooms.clear();

        self.element.innerHTML = '';

        wrapper = document.createElement( 'div' );
        wrapper.className = 'er-wrapper';

        const title = document.createElement( 'h2' );
        title.className = 'er-title';
        title.textContent = escape_room.title || '';
        wrapper.appendChild( title );

        rooms_el = document.createElement( 'div' );
        wrapper.appendChild( rooms_el );

        const inventory_el = document.createElement( 'div' );
        wrapper.appendChild( inventory_el );
        self.element.appendChild( wrapper );

        // ccm.component dependencies provide .instance() and .start()
        logic = await self.logic.instance( {
          escape_room,
          onfinish: ( _, results ) => showWin( results )
        });

        await self.inventory.start( { root: inventory_el, logic } );

        orderedRooms( escape_room ).forEach( room => rooms_el.appendChild( renderRoomPanel( room, escape_room ) ) );

        for ( const room of escape_room.rooms || [] ) {
          if ( logic.isUnlocked( room.id ) ) openRoom( room, false );
        }

        logic.subscribe( ( state, type, data ) => {
          if ( type === 'room_unlocked' ) {
            const room = ( escape_room.rooms || [] ).find( r => r.id === data.room_id );
            if ( room ) openRoom( room, true );
          }
          if ( type === 'puzzle_solved' ) markSolved( data.puzzle_id );
          if ( type === 'puzzle_failed' ) offerRetry( data.puzzle_id );
        });
      };

      this.getLogic = () => logic;

      // ─── Rendering ──────────────────────────────────────────────────────────

      function orderedRooms( escape_room ) {
        const rooms = escape_room.rooms || [];
        const start = rooms.find( r => r.id === escape_room.start_room );
        return start ? [ start, ...rooms.filter( r => r !== start ) ] : rooms;
      }

      function renderRoomPanel( room, escape_room ) {
        const panel = document.createElement( 'section' );
        panel.className = 'er-room er-locked';
        panel.dataset.room = room.id;

        const header = document.createElement( 'h3' );
        header.className = 'er-room-title';
        header.textContent = '🚪 ' + ( room.title || room.id );
        const status = document.createElement( 'span' );
        status.className = 'er-room-status';
        status.textContent = self.texts.locked;
        header.appendChild( status );
        panel.appendChild( header );

        const body = document.createElement( 'div' );
        body.className = 'er-room-body';

        const unlockers = [];
        ( escape_room.rooms || [] ).forEach( r => ( r.puzzles || [] ).forEach( p => {
          if ( ( p.unlocks || [] ).includes( room.id ) ) unlockers.push( p.title || self.texts.untitled );
        }));
        const info = document.createElement( 'p' );
        info.className = 'er-muted';
        info.textContent = unlockers.length
          ? `${ self.texts.unlocked_by } ${ unlockers.join( ', ' ) }`
          : self.texts.unreachable;
        body.appendChild( info );

        panel.appendChild( body );
        return panel;
      }

      function openRoom( room, just_unlocked ) {
        if ( opened_rooms.has( room.id ) ) return;
        opened_rooms.add( room.id );

        const panel = [ ...rooms_el.children ].find( el => el.dataset.room === room.id );
        if ( !panel ) return;
        panel.classList.remove( 'er-locked' );

        const status = panel.querySelector( '.er-room-status' );
        status.textContent = just_unlocked ? self.texts.just_unlocked : '';
        status.classList.toggle( 'er-status-new', just_unlocked );

        const body = panel.querySelector( '.er-room-body' );
        body.innerHTML = '';

        const puzzles = room.puzzles || [];
        if ( !puzzles.length ) {
          const empty = document.createElement( 'p' );
          empty.className = 'er-muted';
          empty.textContent = self.texts.empty_room;
          body.appendChild( empty );
        }

        puzzles.forEach( ( puzzle, i ) => {
          const slot = document.createElement( 'div' );
          slot.className = 'er-puzzle';
          slot.dataset.puzzle = puzzle.id;

          const title = document.createElement( 'h4' );
          title.className = 'er-puzzle-title';
          title.textContent = puzzle.title || `${ self.texts.untitled } ${ i + 1 }`;
          slot.appendChild( title );

          const container = document.createElement( 'div' );
          container.className = 'er-puzzle-content';
          slot.appendChild( container );
          body.appendChild( slot );

          startPuzzle( puzzle, container );
        });

        if ( just_unlocked ) panel.scrollIntoView( { behavior: 'smooth', block: 'start' } );
      }

      async function startPuzzle( puzzle, container ) {
        const config = Object.assign( clone( puzzle.config || {} ), {
          root: container,
          onfinish: logic.createPuzzleHandler( puzzle.id )
        });
        try {
          await self.ccm.start( puzzle.component, config );
        } catch ( e ) {
          console.error( `[escape_room] Puzzle "${ puzzle.id }" could not be started:`, e );
          const error = document.createElement( 'p' );
          error.className = 'er-error';
          error.textContent = self.texts.load_error;
          container.appendChild( error );
        }
      }

      function markSolved( puzzle_id ) {
        const slot = rooms_el.querySelector( `[data-puzzle="${ CSS.escape( puzzle_id ) }"]` );
        if ( !slot || slot.querySelector( '.er-solved' ) ) return;
        const badge = document.createElement( 'span' );
        badge.className = 'er-solved';
        badge.textContent = self.texts.solved;
        slot.querySelector( '.er-puzzle-title' ).appendChild( badge );
      }

      function offerRetry( puzzle_id ) {
        const slot = rooms_el.querySelector( `[data-puzzle="${ CSS.escape( puzzle_id ) }"]` );
        if ( !slot || slot.querySelector( '.er-retry' ) ) return;
        const retry = document.createElement( 'div' );
        retry.className = 'er-retry';
        const text = document.createElement( 'span' );
        text.textContent = self.texts.failed;
        const button = document.createElement( 'button' );
        button.textContent = self.texts.retry;
        button.addEventListener( 'click', () => {
          retry.remove();
          const container = slot.querySelector( '.er-puzzle-content' );
          container.innerHTML = '';
          startPuzzle( logic.getPuzzle( puzzle_id ), container );
        });
        retry.appendChild( text );
        retry.appendChild( button );
        slot.appendChild( retry );
      }

      function showWin( results ) {
        const seconds = Math.round( ( results.game_finished_at - results.game_started_at ) / 1000 );
        const banner = document.createElement( 'div' );
        banner.className = 'er-win';
        banner.textContent = self.texts.won.replace( '%s', seconds );
        wrapper.insertBefore( banner, rooms_el );
        banner.scrollIntoView( { behavior: 'smooth', block: 'center' } );
        self.onfinish && self.onfinish( self, results );
      }

      function clone( obj ) {
        return JSON.parse( JSON.stringify( obj ) );
      }

    }
  };

  let b="ccm."+component.name+(component.version?"-"+component.version.join("."):"")+".js";if(window.ccm&&null===window.ccm.files[b])return window.ccm.files[b]=component;(b=window.ccm&&window.ccm.components[component.name])&&b.ccm&&(component.ccm=b.ccm);"string"===typeof component.ccm&&(component.ccm={url:component.ccm});let c=(component.ccm.url.match(/(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)/)||[""])[0];if(window.ccm&&window.ccm[c])window.ccm[c].component(component);else{var a=document.createElement("script");document.head.appendChild(a);component.ccm.integrity&&a.setAttribute("integrity",component.ccm.integrity);component.ccm.crossorigin&&a.setAttribute("crossorigin",component.ccm.crossorigin);a.onload=function(){window.ccm[c].component(component);document.head.removeChild(a)};a.src=component.ccm.url}
})();
