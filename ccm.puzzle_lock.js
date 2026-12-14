/**
 * @overview ccmjs-based web component for a combination lock puzzle
 * @author
 * @license MIT License
 * @version 1.0.0
 *
 * A visual, interactive combination lock (like a safe dial or code lock).
 * Players click up/down arrows to set each digit and press "Unlock".
 * Reports success/failure via onfinish (compatible with escape_logic).
 *
 * Two visual modes:
 *   "digits" → classic number pad with up/down arrows (default)
 *   "dial"   → rotatable SVG dial (immersive, harder)
 */

( () => {

  const component = {

    name: 'puzzle_lock',

    ccm: 'https://ccmjs.github.io/ccm/versions/ccm-27.5.0.min.js',

    config: {
      "helper": [ "ccm.load", "https://ccmjs.github.io/akless-components/modules/versions/helper-7.0.0.mjs" ],

      /**
       * The secret combination. An array of digits (0–9).
       * Example: [3, 7, 2] → three-digit lock with solution "372"
       */
      "solution": [ 0, 0, 0 ],

      /**
       * Visual mode: "digits" or "dial"
       */
      "mode": "digits",

      /**
       * Flavor text shown above the lock.
       */
      "description": "Gib die geheime Kombination ein, um das Schloss zu öffnen.",

      /**
       * Label for the unlock button.
       */
      "button_label": "🔓 Öffnen",

      /**
       * Max number of failed attempts before showing a hint.
       * Set to 0 to disable hints.
       */
      "max_attempts": 3,

      /**
       * Optional hint shown after max_attempts failed tries.
       */
      "hint": "",

      /**
       * Per-digit clues shown above each dial so players know which question
       * corresponds to which position.
       * Example: ["Atomic number of Li?", "Atomic number of N?", "Atomic number of He?"]
       * Length must match solution length. Leave empty to show no clues.
       */
      "clues": [],

      /**
       * Sound feedback (uses Web Audio API, no external dependency).
       * true = enable click/success/fail sounds
       */
      "sound": true,

      /**
       * onfinish: compatible with escape_logic.createPuzzleHandler()
       * Receives: { solved: true/false, input: [...], solution: [...], attempts: n }
       */
      // "onfinish": results => console.log( results )
    },

    Instance: function () {

      let $;
      const self = this;

      /** Shadow root — created once, reused on re-render */
      let shadow;

      /** Current digit values (one per solution digit) */
      let current_values = [];

      /** Number of failed attempts */
      let attempts = 0;

      /** Whether the lock has been solved */
      let solved = false;

      // ─── Lifecycle ──────────────────────────────────────────────────────────

      this.init = async () => {
        $ = Object.assign( {}, this.ccm.helper, this.helper );
      };

      this.start = async () => {
        // Initialize all dials to 0
        current_values = self.solution.map( () => 0 );
        solved = false;
        attempts = 0;
        render();
      };

      // ─── Rendering ──────────────────────────────────────────────────────────

      function render() {
        // Create shadow DOM once; clear on re-renders
        if ( !shadow ) shadow = self.element.attachShadow( { mode: 'open' } );
        shadow.innerHTML = '';

        // CSS lives inside the shadow — no global pollution
        const style = document.createElement( 'style' );
        style.textContent = `
          @keyframes lock-shake {
            0%, 100% { transform: translateX(0); }
            20%, 60% { transform: translateX(-6px); }
            40%, 80% { transform: translateX(6px); }
          }
          @keyframes lock-open {
            0%   { transform: scale(1); }
            50%  { transform: scale(1.15) rotate(-5deg); }
            100% { transform: scale(1); }
          }
          @keyframes digit-spin {
            0%   { transform: translateY(0); opacity: 1; }
            50%  { transform: translateY(-10px); opacity: 0; }
            51%  { transform: translateY(10px); opacity: 0; }
            100% { transform: translateY(0); opacity: 1; }
          }
          button { font-family: inherit; }
        `;
        shadow.appendChild( style );

        const wrapper = document.createElement( 'div' );
        wrapper.style.cssText = `
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 16px;
          padding: 24px;
          background: linear-gradient(135deg, var(--lock-bg-from, #1a1a2e), var(--lock-bg-to, #16213e));
          border-radius: 16px;
          border: 2px solid var(--lock-border, #4a4a8a);
          box-shadow: 0 8px 32px rgba(0,0,0,0.6), inset 0 1px 0 rgba(255,255,255,0.1);
          font-family: 'Segoe UI', monospace;
          max-width: 400px;
          margin: 0 auto;
          color: var(--lock-color, #eee);
        `;

        // ── Description ────────────────────────────────────────────────────
        if ( self.description ) {
          const desc = document.createElement( 'p' );
          desc.style.cssText = 'text-align: center; color: #aaa; font-size: 0.9rem; margin: 0; max-width: 300px;';
          desc.textContent = self.description;
          wrapper.appendChild( desc );
        }

        // ── Lock body ──────────────────────────────────────────────────────
        const lock_body = document.createElement( 'div' );
        lock_body.id = 'lock-body';
        lock_body.style.cssText = `
          display: flex;
          flex-direction: column;
          align-items: center;
          background: rgba(255,255,255,0.05);
          border-radius: 12px;
          padding: 20px;
          border: 1px solid rgba(255,255,255,0.1);
        `;

        // Lock icon
        const lock_icon = document.createElement( 'div' );
        lock_icon.id = 'lock-icon';
        lock_icon.style.cssText = 'font-size: 2.5rem; margin-bottom: 16px;';
        lock_icon.textContent = '🔒';
        lock_body.appendChild( lock_icon );

        // ── Per-digit clues ────────────────────────────────────────────────
        if ( self.clues && self.clues.length > 0 ) {
          const clue_list = document.createElement( 'ol' );
          clue_list.style.cssText = `
            margin: 0 0 14px 0;
            padding: 0;
            list-style: none;
            display: flex;
            flex-direction: column;
            gap: 6px;
            width: 100%;
          `;

          self.solution.forEach( ( _, i ) => {
            const clue_text = self.clues[ i ] || '';
            if ( !clue_text ) return;

            const item = document.createElement( 'li' );
            item.style.cssText = `
              display: flex;
              align-items: flex-start;
              gap: 8px;
              font-size: 0.82rem;
              color: #ccc;
              background: rgba(255,255,255,0.05);
              border-radius: 6px;
              padding: 6px 10px;
              border-left: 3px solid ${ dialAccentColor( i ) };
            `;

            const badge = document.createElement( 'span' );
            badge.style.cssText = `
              flex-shrink: 0;
              font-weight: bold;
              font-size: 0.78rem;
              color: ${ dialAccentColor( i ) };
              min-width: 18px;
            `;
            badge.textContent = `${ i + 1 }.`;

            const text = document.createElement( 'span' );
            text.textContent = clue_text;

            item.appendChild( badge );
            item.appendChild( text );
            clue_list.appendChild( item );
          });

          lock_body.appendChild( clue_list );
        }

        // ── Digit dials ────────────────────────────────────────────────────
        const dials_row = document.createElement( 'div' );
        dials_row.style.cssText = 'display: flex; gap: 10px;';

        self.solution.forEach( ( _, i ) => {
          const dial = createDial( i );
          dials_row.appendChild( dial );
        });

        lock_body.appendChild( dials_row );
        wrapper.appendChild( lock_body );

        // ── Unlock button ──────────────────────────────────────────────────
        const btn = document.createElement( 'button' );
        btn.id = 'unlock-btn';
        btn.textContent = self.button_label;
        btn.style.cssText = `
          padding: 10px 28px;
          background: linear-gradient(135deg, var(--lock-accent, #4a4a8a), var(--lock-accent2, #7c5cbf));
          color: white;
          border: none;
          border-radius: 8px;
          font-size: 1rem;
          cursor: pointer;
          transition: transform 0.1s, box-shadow 0.2s;
          box-shadow: 0 4px 12px rgba(124,92,191,0.4);
          font-weight: bold;
          letter-spacing: 0.05em;
        `;
        btn.addEventListener( 'mouseenter', () => btn.style.transform = 'scale(1.04)' );
        btn.addEventListener( 'mouseleave', () => btn.style.transform = 'scale(1)' );
        btn.addEventListener( 'click', checkSolution );
        wrapper.appendChild( btn );

        // ── Feedback area ──────────────────────────────────────────────────
        const feedback = document.createElement( 'div' );
        feedback.id = 'lock-feedback';
        feedback.style.cssText = 'font-size: 0.9rem; min-height: 24px; text-align: center;';
        wrapper.appendChild( feedback );

        // ── Hint area ─────────────────────────────────────────────────────
        const hint_el = document.createElement( 'div' );
        hint_el.id = 'lock-hint';
        hint_el.style.cssText = 'font-size: 0.8rem; color: #f5a623; display: none; text-align: center;';
        wrapper.appendChild( hint_el );

        shadow.appendChild( wrapper );
        const width = self.element.getBoundingClientRect().width;
        if (width < 400) wrapper.style.fontSize = '0.85rem';
      }

      /**
       * Creates a single digit dial (up/down arrows + digit display).
       * @param {number} index - which digit position
       * @returns {HTMLElement}
       */
      function createDial( index ) {
        const dial = document.createElement( 'div' );
        dial.className = 'lock-dial';
        dial.style.cssText = `
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          width: 48px;
        `;

        // Position label (only shown when clues are configured)
        if ( self.clues && self.clues.length > 0 ) {
          const pos_label = document.createElement( 'div' );
          pos_label.style.cssText = `
            font-size: 0.7rem;
            font-weight: bold;
            color: ${ dialAccentColor( index ) };
            text-align: center;
            margin-bottom: 2px;
            letter-spacing: 0.05em;
          `;
          pos_label.textContent = `${ index + 1 }.`;
          dial.appendChild( pos_label );
        }

        // Up arrow
        const up = document.createElement( 'button' );
        up.textContent = '▲';
        up.style.cssText = arrowStyle();
        up.addEventListener( 'click', () => changeDial( index, 1 ) );

        // Digit display
        const display = document.createElement( 'div' );
        display.id = `dial-display-${index}`;
        display.style.cssText = `
          width: 48px;
          height: 60px;
          background: linear-gradient(180deg, #0a0a1a, #1a1a2e);
          border: 2px solid #4a4a8a;
          border-radius: 8px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 1.8rem;
          font-weight: bold;
          color: #e0d0ff;
          font-family: 'Courier New', monospace;
          box-shadow: inset 0 2px 8px rgba(0,0,0,0.6);
          user-select: none;
        `;
        display.textContent = current_values[ index ];

        // Down arrow
        const down = document.createElement( 'button' );
        down.textContent = '▼';
        down.style.cssText = arrowStyle();
        down.addEventListener( 'click', () => changeDial( index, -1 ) );

        dial.appendChild( up );
        dial.appendChild( display );
        dial.appendChild( down );

        return dial;
      }

      /**
       * Returns a distinct accent colour for each dial position (cycles after 6).
       * @param {number} index
       * @returns {string} CSS colour
       */
      function dialAccentColor( index ) {
        const palette = [ '#b39ddb', '#64b5f6', '#81c784', '#ffd54f', '#ff8a65', '#f06292' ];
        return palette[ index % palette.length ];
      }

      function arrowStyle() {
        return `
          background: rgba(255,255,255,0.08);
          border: 1px solid rgba(255,255,255,0.15);
          border-radius: 4px;
          color: #aaa;
          font-size: 0.75rem;
          width: 32px;
          height: 24px;
          cursor: pointer;
          transition: background 0.15s;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 0;
        `;
      }

      /**
       * Changes a dial value by delta, wrapping 0–9.
       * @param {number} index
       * @param {number} delta - +1 or -1
       */
      function changeDial( index, delta ) {
        if ( solved ) return;
        current_values[ index ] = ( ( current_values[ index ] + delta ) + 10 ) % 10;
        const display = shadow.querySelector( `#dial-display-${index}` );
        if ( display ) {
          // Update value immediately — animation is purely decorative
          display.textContent = current_values[ index ];
          display.style.animation = '';
          void display.offsetHeight; // force reflow to restart animation
          display.style.animation = 'digit-spin 0.2s ease';
        }
      }

      /**
       * Checks if the current combination matches the solution.
       */
      function checkSolution() {
        if ( solved ) return;

        const is_correct = self.solution.every( ( digit, i ) => digit === current_values[ i ] );

        if ( is_correct ) {
          onSuccess();
        } else {
          attempts++;
          onFail();
        }
      }

      function onSuccess() {
        solved = true;

        const lock_icon = shadow.querySelector( '#lock-icon' );
        const feedback  = shadow.querySelector( '#lock-feedback' );
        const btn       = shadow.querySelector( '#unlock-btn' );
        const lock_body = shadow.querySelector( '#lock-body' );

        if ( lock_icon ) {
          lock_icon.textContent = '🔓';
          lock_icon.style.animation = 'lock-open 0.6s ease';
        }
        if ( lock_body ) lock_body.style.borderColor = 'rgba(100,220,100,0.5)';
        if ( feedback )  {
          feedback.textContent = '✅ Richtig! Das Schloss öffnet sich …';
          feedback.style.color = '#6edc6e';
        }
        if ( btn ) {
          btn.disabled = true;
          btn.style.opacity = '0.5';
        }

        playSuccess();

        setTimeout( () => {
          self.onfinish && self.onfinish({
            solved: true,
            input: [ ...current_values ],
            solution: [ ...self.solution ],
            attempts
          });
        }, 800 );
      }

      function onFail() {
        const lock_body = shadow.querySelector( '#lock-body' );
        const feedback  = shadow.querySelector( '#lock-feedback' );
        const hint_el   = shadow.querySelector( '#lock-hint' );

        if ( lock_body ) {
          lock_body.style.animation = 'lock-shake 0.4s ease';
          lock_body.addEventListener( 'animationend', () => {
            lock_body.style.animation = '';
          }, { once: true });
        }
        if ( feedback ) {
          feedback.textContent = `❌ Falsche Kombination. (${ attempts }. Versuch)`;
          feedback.style.color = '#ff6b6b';
        }

        // Show hint after max_attempts
        if ( self.max_attempts > 0 && attempts >= self.max_attempts && self.hint && hint_el ) {
          hint_el.textContent = `💡 Tipp: ${ self.hint }`;
          hint_el.style.display = 'block';
        }

        // Report fail after many attempts (so logic can handle it)
        if ( self.max_attempts > 0 && attempts >= self.max_attempts * 2 ) {
          self.onfinish && self.onfinish({
            solved: false,
            input: [ ...current_values ],
            solution: [ ...self.solution ],
            attempts
          });
        }
      }

      // ─── Web Audio sound effects ─────────────────────────────────────────

      function getAudioCtx() {
        if ( !self._audio_ctx ) {
          try { self._audio_ctx = new ( window.AudioContext || window.webkitAudioContext )(); }
          catch (e) {}
        }
        return self._audio_ctx;
      }

      function playClick() {
        if ( !self.sound ) return;
        const ctx = getAudioCtx();
        if ( !ctx ) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect( gain ); gain.connect( ctx.destination );
        osc.frequency.value = 220;
        osc.type = 'square';
        gain.gain.setValueAtTime( 0.05, ctx.currentTime );
        gain.gain.exponentialRampToValueAtTime( 0.001, ctx.currentTime + 0.08 );
        osc.start(); osc.stop( ctx.currentTime + 0.08 );
      }

      function playSuccess() {
        if ( !self.sound ) return;
        const ctx = getAudioCtx();
        if ( !ctx ) return;
        [ 440, 550, 660, 880 ].forEach( ( freq, i ) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect( gain ); gain.connect( ctx.destination );
          osc.frequency.value = freq;
          osc.type = 'sine';
          const t = ctx.currentTime + i * 0.1;
          gain.gain.setValueAtTime( 0.2, t );
          gain.gain.exponentialRampToValueAtTime( 0.001, t + 0.3 );
          osc.start( t ); osc.stop( t + 0.3 );
        });
      }

      function playFail() {
        if ( !self.sound ) return;
        const ctx = getAudioCtx();
        if ( !ctx ) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect( gain ); gain.connect( ctx.destination );
        osc.frequency.setValueAtTime( 200, ctx.currentTime );
        osc.frequency.linearRampToValueAtTime( 120, ctx.currentTime + 0.3 );
        osc.type = 'sawtooth';
        gain.gain.setValueAtTime( 0.15, ctx.currentTime );
        gain.gain.exponentialRampToValueAtTime( 0.001, ctx.currentTime + 0.3 );
        osc.start(); osc.stop( ctx.currentTime + 0.3 );
      }

      /**
       * Returns current state.
       * @returns {Object}
       */
      this.getValue = () => ({
        solved,
        input: [ ...current_values ],
        solution: [ ...self.solution ],
        attempts
      });

    }
  };

  let b="ccm."+component.name+(component.version?"-"+component.version.join("."):"")+".js";if(window.ccm&&null===window.ccm.files[b])return window.ccm.files[b]=component;(b=window.ccm&&window.ccm.components[component.name])&&b.ccm&&(component.ccm=b.ccm);"string"===typeof component.ccm&&(component.ccm={url:component.ccm});let c=(component.ccm.url.match(/(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)/)||[""])[0];if(window.ccm&&window.ccm[c])window.ccm[c].component(component);else{var a=document.createElement("script");document.head.appendChild(a);component.ccm.integrity&&a.setAttribute("integrity",component.ccm.integrity);component.ccm.crossorigin&&a.setAttribute("crossorigin",component.ccm.crossorigin);a.onload=function(){window.ccm[c].component(component);document.head.removeChild(a)};a.src=component.ccm.url}
})();
