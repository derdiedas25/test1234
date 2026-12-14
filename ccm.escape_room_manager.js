/**
 * @overview ccmjs-based web component for managing many escape rooms
 * @author 
 * @license MIT License
 * @version 1.0.0
 *
 * Teachers create, edit, test, share and delete escape rooms here.
 * Everything the component needs is declared as ccm dependencies in its config
 * and resolved by ccm before the instance starts:
 *   - store:     [ "ccm.store", … ]      – datastore with one dataset per escape room
 *   - templates: [ "ccm.load", … ]       – starting points for new escape rooms (JSON file)
 *   - builder:   [ "ccm.component", … ]  – the editor (ccm.escape_builder.js)
 *   - player:    [ "ccm.component", … ]  – the game (ccm.escape_room.js)
 *   - css:       [ "ccm.load", … ]       – styles, loaded into this instance's shadow root
 *
 * Dataset format in the store:
 *   { key, title, escape_room, created_at, updated_at }   (created_at/updated_at are set by the server)
 * The student page (spielen.html?raum=<key>) reads the same dataset with ccm.get().
 */

( () => {

  const component = {

    name: 'escape_room_manager',

    ccm: 'https://ccmjs.github.io/ccm/versions/ccm-27.5.0.min.js',

    config: {

      "store": [ "ccm.store", { "url": "https://ccm2.inf.h-brs.de", "name": "escape_room_rooms" } ],

      // GET instead of ccm's default POST, so the file also loads from static hosting (GitHub Pages)
      "templates": [ "ccm.load", { "url": "./resources/vorlagen.json", "method": "get" } ],

      "builder": [ "ccm.component", "./ccm.escape_builder.js" ],
      "player": [ "ccm.component", "./ccm.escape_room.js" ],

      "css": [ "ccm.load", "./resources/escape_room_manager.css" ],

      /**
       * Page that students open; the dataset key is appended as ?raum=<key>.
       */
      "play_page": "./spielen.html",

      /**
       * Optional: key of an escape room that is opened in the editor right away.
       */
      // "open": "<key>",

      "texts": {
        "heading": "📚 Meine Escape-Rooms",
        "intro": "Hier legen Sie Escape-Rooms an, bearbeiten, testen und löschen sie. Jeder Escape-Room hat einen eigenen Link für die Schüler.",
        "shared_list_note": "Hinweis zum Prototyp: Es gibt noch keine Anmeldung. Alle, die diese Seite nutzen, sehen dieselbe Liste.",
        "new_label": "Neuer Escape-Room:",
        "create": "➕ Anlegen",
        "loading": "Escape-Rooms werden geladen …",
        "load_error": "⚠ Die Escape-Rooms konnten nicht geladen werden. Bitte die Internetverbindung prüfen.",
        "retry": "Erneut versuchen",
        "empty": "Noch keine Escape-Rooms gespeichert. Legen Sie oben einen neuen an.",
        "untitled": "Ohne Titel",
        "meta": "%r Räume · %p Rätsel · zuletzt geändert %d",
        "edit": "✏ Bearbeiten",
        "test": "▶ Testen",
        "link": "🔗 Schülerlink",
        "delete": "🗑 Löschen",
        "link_intro": "Diesen Link an die Schüler geben. Sie sehen nur das Spiel, nicht den Editor. Gespeicherte Änderungen sehen sie beim nächsten Öffnen.",
        "copy": "Kopieren",
        "copied": "Kopiert ✓",
        "open_link": "Öffnen",
        "confirm_delete": "„%s“ endgültig löschen? Das kann nicht rückgängig gemacht werden, und der Schülerlink funktioniert danach nicht mehr.",
        "confirm_delete_yes": "Ja, endgültig löschen",
        "cancel": "Abbrechen",
        "deleted": "„%s“ wurde gelöscht.",
        "delete_error": "⚠ Löschen fehlgeschlagen. Bitte erneut versuchen.",
        "create_error": "⚠ Der Escape-Room konnte nicht angelegt werden. Bitte die Internetverbindung prüfen.",
        "not_found": "⚠ Dieser Escape-Room wurde nicht gefunden. Vielleicht wurde er gelöscht.",
        "back_to_list": "← Alle Escape-Rooms",
        "back_to_editor": "← Zurück zum Editor",
        "restart": "↺ Neu starten",
        "testing": "Testlauf:",
        "save_and_test": "💾 Speichern & testen",
        "save": "💾 Speichern",
        "saving": "Wird gespeichert …",
        "saved": "✓ Gespeichert um %s Uhr",
        "save_error": "⚠ Speichern fehlgeschlagen. Bitte die Internetverbindung prüfen und erneut versuchen.",
        "unsaved": "Es gibt ungespeicherte Änderungen. Wenn Sie jetzt zurückgehen, gehen sie verloren.",
        "discard": "Änderungen verwerfen",
        "stay": "Weiter bearbeiten"
      }

    },

    Instance: function () {

      const self = this;

      /** container of the current view (list, editor or test run) */
      let main;

      /** dataset of the escape room that is open in the editor or test run */
      let current = null;

      /** running builder instance and the JSON it had when last saved (detects unsaved changes) */
      let builder = null;
      let saved_json = '';

      this.start = async () => {
        self.element.innerHTML = '';
        main = el( 'div', 'erm' );
        self.element.appendChild( main );

        if ( self.open ) {
          const dataset = await self.store.get( self.open ).catch( () => null );
          if ( dataset && dataset.escape_room ) return openEditor( dataset );
          return showList( self.texts.not_found, true );
        }
        await showList();
      };

      // ─── List view ──────────────────────────────────────────────────────────

      async function showList( notice, is_error ) {
        current = null;
        builder = null;
        main.innerHTML = '';

        main.appendChild( el( 'h2', 'erm-heading', self.texts.heading ) );
        main.appendChild( el( 'p', 'erm-intro', self.texts.intro ) );

        // new escape room from a template
        const create_row = el( 'div', 'erm-create' );
        const label = el( 'label', '', self.texts.new_label );
        const select = el( 'select', 'erm-select' );
        select.id = 'erm-template';
        label.htmlFor = select.id;
        self.templates.forEach( template => select.appendChild( new Option( template.label, template.id ) ) );
        const create_btn = button( self.texts.create, 'erm-btn erm-btn-primary', () => create( select.value, create_btn ) );
        create_row.append( label, select, create_btn );
        main.appendChild( create_row );

        const notice_el = el( 'p', 'erm-notice' + ( is_error ? ' erm-error' : '' ), notice || '' );
        notice_el.hidden = !notice;
        main.appendChild( notice_el );

        const list = el( 'div', 'erm-list' );
        list.appendChild( el( 'p', 'erm-muted', self.texts.loading ) );
        main.appendChild( list );
        main.appendChild( el( 'p', 'erm-muted erm-small', self.texts.shared_list_note ) );

        let rooms;
        try {
          rooms = await self.store.get( {} );   // query object → all datasets
        } catch ( e ) {
          console.error( e );
          list.innerHTML = '';
          list.appendChild( el( 'p', 'erm-error', self.texts.load_error ) );
          list.appendChild( button( self.texts.retry, 'erm-btn', () => showList() ) );
          return;
        }

        list.innerHTML = '';
        rooms = ( rooms || [] ).filter( dataset => dataset && dataset.escape_room );
        if ( !rooms.length ) list.appendChild( el( 'p', 'erm-muted', self.texts.empty ) );
        rooms
          .sort( ( a, b ) => String( b.updated_at || '' ).localeCompare( String( a.updated_at || '' ) ) )
          .forEach( dataset => list.appendChild( renderCard( dataset ) ) );
      }

      function renderCard( dataset ) {
        const card = el( 'div', 'erm-card' );
        card.dataset.key = dataset.key;

        const info = el( 'div', 'erm-card-info' );
        info.appendChild( el( 'h3', 'erm-card-title', titleOf( dataset ) ) );
        const escape_room = dataset.escape_room;
        const room_count = ( escape_room.rooms || [] ).length;
        const puzzle_count = ( escape_room.rooms || [] ).reduce( ( sum, room ) => sum + ( room.puzzles || [] ).length, 0 );
        info.appendChild( el( 'p', 'erm-muted', self.texts.meta
          .replace( '%r', room_count )
          .replace( '%p', puzzle_count )
          .replace( '%d', formatDate( dataset.updated_at ) ) ) );
        card.appendChild( info );

        const extra = el( 'div', 'erm-card-extra' );
        extra.hidden = true;
        const toggleExtra = render => {
          const was_open = !extra.hidden && extra.dataset.view === render.name;
          extra.innerHTML = '';
          extra.hidden = was_open;
          if ( was_open ) return;
          extra.dataset.view = render.name;
          render();
        };

        const showLink = () => extra.appendChild( renderLinkPanel( dataset.key ) );
        const confirmDelete = () => {
          extra.appendChild( el( 'p', 'erm-warning', self.texts.confirm_delete.replace( '%s', titleOf( dataset ) ) ) );
          const row = el( 'div', 'erm-row' );
          const yes = button( self.texts.confirm_delete_yes, 'erm-btn erm-btn-danger', async () => {
            yes.disabled = true;
            try {
              await self.store.del( dataset.key );
            } catch ( e ) {
              console.error( e );
              yes.disabled = false;
              extra.appendChild( el( 'p', 'erm-error', self.texts.delete_error ) );
              return;
            }
            showList( self.texts.deleted.replace( '%s', titleOf( dataset ) ) );
          });
          row.append( yes, button( self.texts.cancel, 'erm-btn', () => { extra.innerHTML = ''; extra.hidden = true; } ) );
          extra.appendChild( row );
        };

        const actions = el( 'div', 'erm-row' );
        actions.append(
          button( self.texts.edit, 'erm-btn erm-btn-primary', () => openEditor( dataset ) ),
          button( self.texts.test, 'erm-btn', () => { current = dataset; showTest(); } ),
          button( self.texts.link, 'erm-btn', () => toggleExtra( showLink ) ),
          button( self.texts.delete, 'erm-btn erm-btn-danger-outline', () => toggleExtra( confirmDelete ) )
        );
        card.append( actions, extra );
        return card;
      }

      function renderLinkPanel( key ) {
        const panel = el( 'div', 'erm-link-panel' );
        panel.appendChild( el( 'p', 'erm-small', self.texts.link_intro ) );
        const row = el( 'div', 'erm-row' );
        const url = playUrl( key );
        const input = el( 'input', 'erm-link-input' );
        input.type = 'text';
        input.readOnly = true;
        input.value = url;
        input.addEventListener( 'focus', () => input.select() );
        const copy = button( self.texts.copy, 'erm-btn', async () => {
          try { await navigator.clipboard.writeText( url ); } catch ( e ) { input.select(); document.execCommand( 'copy' ); }
          copy.textContent = self.texts.copied;
          setTimeout( () => copy.textContent = self.texts.copy, 1500 );
        });
        const open = el( 'a', 'erm-btn', self.texts.open_link );
        open.href = url;
        open.target = '_blank';
        open.rel = 'noopener';
        row.append( input, copy, open );
        panel.appendChild( row );
        return panel;
      }

      async function create( template_id, create_btn ) {
        const template = self.templates.find( t => t.id === template_id ) || self.templates[ 0 ];
        const escape_room = clone( template.escape_room );
        const dataset = {
          key: self.ccm.helper.generateKey(),
          title: escape_room.title || self.texts.untitled,
          escape_room
        };
        create_btn.disabled = true;
        try {
          await self.store.set( dataset );
        } catch ( e ) {
          console.error( e );
          create_btn.disabled = false;
          const notice = main.querySelector( '.erm-notice' );
          notice.textContent = self.texts.create_error;
          notice.className = 'erm-notice erm-error';
          notice.hidden = false;
          return;
        }
        await openEditor( dataset );
      }

      // ─── Editor view ────────────────────────────────────────────────────────

      async function openEditor( dataset ) {
        current = dataset;
        main.innerHTML = '';

        const toolbar = el( 'div', 'erm-toolbar' );
        const status = el( 'span', 'erm-status' );
        toolbar.append( button( self.texts.back_to_list, 'erm-btn', () => leaveEditor() ), status );
        main.appendChild( toolbar );

        const leave_warning = el( 'div', 'erm-leave-warning' );
        leave_warning.hidden = true;
        main.appendChild( leave_warning );

        const link = renderLinkPanel( dataset.key );
        link.classList.add( 'erm-link-editor' );
        main.appendChild( link );

        const builder_el = el( 'div', 'erm-builder' );
        main.appendChild( builder_el );

        builder = await self.builder.start( {
          root: builder_el,
          escape_room: clone( dataset.escape_room ),
          submit: self.texts.save_and_test,
          share: self.texts.save,
          onfinish: async ( _, escape_room ) => { if ( await save( escape_room, status ) ) showTest(); },
          onshare: ( _, escape_room ) => save( escape_room, status )
        } );
        saved_json = JSON.stringify( builder.getValue() );
      }

      async function save( escape_room, status ) {
        status.className = 'erm-status';
        status.textContent = self.texts.saving;
        const dataset = {
          key: current.key,
          title: escape_room.title || self.texts.untitled,
          escape_room: clone( escape_room )
        };
        try {
          await self.store.set( dataset );
        } catch ( e ) {
          console.error( e );
          status.className = 'erm-status erm-error';
          status.textContent = self.texts.save_error;
          return false;
        }
        current = Object.assign( {}, current, dataset );
        saved_json = JSON.stringify( escape_room );
        const time = new Date().toLocaleTimeString( 'de-DE', { hour: '2-digit', minute: '2-digit' } );
        status.className = 'erm-status erm-ok';
        status.textContent = self.texts.saved.replace( '%s', time );
        return true;
      }

      function leaveEditor() {
        if ( !builder || JSON.stringify( builder.getValue() ) === saved_json ) return showList();
        const warning = main.querySelector( '.erm-leave-warning' );
        warning.innerHTML = '';
        warning.appendChild( el( 'p', '', self.texts.unsaved ) );
        const row = el( 'div', 'erm-row' );
        row.append(
          button( self.texts.stay, 'erm-btn erm-btn-primary', () => warning.hidden = true ),
          button( self.texts.discard, 'erm-btn erm-btn-danger-outline', () => showList() )
        );
        warning.appendChild( row );
        warning.hidden = false;
        warning.scrollIntoView( { behavior: 'smooth', block: 'center' } );
      }

      // ─── Test run ───────────────────────────────────────────────────────────

      async function showTest() {
        builder = null;
        main.innerHTML = '';

        const toolbar = el( 'div', 'erm-toolbar' );
        const game_el = el( 'div', 'erm-game' );
        const start = async () => {
          game_el.innerHTML = '';
          const root = el( 'div' );
          game_el.appendChild( root );
          await self.player.start( { root, escape_room: clone( current.escape_room ) } );
        };
        toolbar.append(
          button( self.texts.back_to_editor, 'erm-btn', () => openEditor( current ) ),
          button( self.texts.restart, 'erm-btn', () => start() ),
          button( self.texts.back_to_list, 'erm-btn', () => showList() ),
          el( 'span', 'erm-muted', `${ self.texts.testing } ${ titleOf( current ) }` )
        );
        main.append( toolbar, game_el );
        window.scrollTo( { top: main.getBoundingClientRect().top + window.scrollY - 20, behavior: 'smooth' } );
        await start();
      }

      // ─── Helpers ────────────────────────────────────────────────────────────

      function playUrl( key ) {
        return new URL( `${ self.play_page }?raum=${ encodeURIComponent( key ) }`, location.href ).href;
      }

      function titleOf( dataset ) {
        return dataset.title || ( dataset.escape_room && dataset.escape_room.title ) || self.texts.untitled;
      }

      function formatDate( value ) {
        const date = value ? new Date( value ) : null;
        return date && !isNaN( date ) ? date.toLocaleString( 'de-DE', { dateStyle: 'medium', timeStyle: 'short' } ) : '–';
      }

      function el( tag, className, text ) {
        const element = document.createElement( tag );
        if ( className ) element.className = className;
        if ( text !== undefined ) element.textContent = text;
        return element;
      }

      function button( text, className, onclick ) {
        const element = el( 'button', className, text );
        element.type = 'button';
        element.addEventListener( 'click', onclick );
        return element;
      }

      function clone( obj ) {
        return JSON.parse( JSON.stringify( obj ) );
      }

    }
  };

  let b="ccm."+component.name+(component.version?"-"+component.version.join("."):"")+".js";if(window.ccm&&null===window.ccm.files[b])return window.ccm.files[b]=component;(b=window.ccm&&window.ccm.components[component.name])&&b.ccm&&(component.ccm=b.ccm);"string"===typeof component.ccm&&(component.ccm={url:component.ccm});let c=(component.ccm.url.match(/(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)/)||[""])[0];if(window.ccm&&window.ccm[c])window.ccm[c].component(component);else{var a=document.createElement("script");document.head.appendChild(a);component.ccm.integrity&&a.setAttribute("integrity",component.ccm.integrity);component.ccm.crossorigin&&a.setAttribute("crossorigin",component.ccm.crossorigin);a.onload=function(){window.ccm[c].component(component);document.head.removeChild(a)};a.src=component.ccm.url}
})();
