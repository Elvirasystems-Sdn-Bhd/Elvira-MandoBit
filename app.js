// ==========================================
// 1. IMMERSIVE GAMING MODE (MANUAL TOGGLE)
// ==========================================
let wakeLock = null;
const fullscreenBtn = document.getElementById('fullscreenBtn');

async function toggleImmersiveMode() {
    try {
        if (!document.fullscreenElement) {
            await document.documentElement.requestFullscreen().catch(e => console.warn(e));
            if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape').catch(e => console.warn(e));
            if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen').catch(e => console.warn(e));
            
            if(fullscreenBtn) {
                fullscreenBtn.innerText = "EXIT FULLSCREEN";
                fullscreenBtn.style.color = "#ff3d71";
                fullscreenBtn.style.borderColor = "#ff3d71";
            }
        } else {
            if (document.exitFullscreen) await document.exitFullscreen();
            if (wakeLock !== null) { wakeLock.release(); wakeLock = null; }
            
            if(fullscreenBtn) {
                fullscreenBtn.innerText = "FULLSCREEN";
                fullscreenBtn.style.color = "#00e5ff";
                fullscreenBtn.style.borderColor = "#00e5ff";
            }
        }
    } catch (err) { console.warn("Immersive API error:", err); }
}

if (fullscreenBtn) fullscreenBtn.addEventListener('click', toggleImmersiveMode);

document.addEventListener('visibilitychange', async () => {
    if (document.fullscreenElement && wakeLock !== null && document.visibilityState === 'visible' && 'wakeLock' in navigator) {
        wakeLock = await navigator.wakeLock.request('screen').catch(e=>{});
    }
});

// Register Service Worker (relative to the page so it works under /Elvira-MandoBit/)
if ('serviceWorker' in navigator) {
    // If a new SW takes over an already-controlled page, reload once to pick up fresh files.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloaded) return;
        reloaded = true;
        location.reload();
    });
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js?v=3', { scope: './', updateViaCache: 'none' })
            .then(reg => reg.update())
            .catch(e => console.warn('Service worker registration failed:', e));
    });
}

// ==========================================
// 2. BLUETOOTH & CONNECTION LOGIC
// ==========================================
// Grab the UI elements
const connectBtn = document.getElementById('connectBtn');
const channelSelect = document.getElementById('channelSelect');
const statusText = document.getElementById('statusText');
const connectOverlay = document.getElementById('connectOverlay'); // Added to hide the menu later

// Micro:Bit UART Service UUIDs
const UART_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const UART_TX_CHARACTERISTIC_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"; // Micro:bit -> Laptop (Listen)
const UART_RX_CHARACTERISTIC_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"; // Laptop -> Micro:bit (Write)

let bluetoothDevice;
let server;
let writeChar; // <--- CRITICAL: Defines the transmitter variable!
let heartbeatInterval = null;
let handshakeWatchdog = null;
let lastPayloadStr = "";
let bleSleepTimer = null;

// Listen for the connect button click
connectBtn.addEventListener('click', async () => {
    // >>> ADD THIS DEBUG BYPASS BLOCK <<<
    if (channelSelect.value === "DEBUG") {
        if (connectOverlay) connectOverlay.style.display = 'none';
        
        const gameControls = document.getElementById('gameControls');
        if (gameControls) gameControls.style.display = 'flex';
        
        const bleStatusText = document.getElementById('bleStatusText');
        if (bleStatusText) {
            bleStatusText.innerText = "*DEBUG MODE (No BLE)";
            bleStatusText.style.color = "#ffdd00"; // Yellow text for debug mode
        }
        requestAnimationFrame(applyResponsiveLayout);
        return; // This completely stops the rest of the Bluetooth code from running!
    }

    try {
        statusText.innerText = "Status: Scanning for Micro:Bit...";
        
        // 1. Request the Bluetooth device
        bluetoothDevice = await navigator.bluetooth.requestDevice({
            filters: [{ namePrefix: 'BBC micro:bit' }],
            optionalServices: [UART_SERVICE_UUID]
        });

        statusText.innerText = "Status: Connecting to " + bluetoothDevice.name + "...";

        // 2. Connect to the GATT server
        server = await bluetoothDevice.gatt.connect();

        // 3. Get the UART Service
        const service = await server.getPrimaryService(UART_SERVICE_UUID);

        // 4. Get BOTH Data Pipelines
        const rxCharacteristic = await service.getCharacteristic(UART_TX_CHARACTERISTIC_UUID); // Listener
        writeChar = await service.getCharacteristic(UART_RX_CHARACTERISTIC_UUID);              // Transmitter

        // 5. Start listening for the handshake string
        await rxCharacteristic.startNotifications();
        rxCharacteristic.addEventListener('characteristicvaluechanged', handleHandshake);

        // 6. Inject the bouncing emoji CSS
        if (!document.getElementById('handshakeStyle')) {
            const style = document.createElement('style');
            style.id = 'handshakeStyle';
            style.innerHTML = `@keyframes handshake-bounce { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-5px); } } .handshake-anim { display: inline-block; animation: handshake-bounce 0.6s ease-in-out infinite; }`;
            document.head.appendChild(style);
        }

        // Show the animated status
        statusText.innerHTML = `Status: Connected! Waiting for handshake <span class="handshake-anim">🤝</span>`;

        // 7. Start the PING watchdog (Sends "PING\n" every 500ms)
        if (handshakeWatchdog) clearInterval(handshakeWatchdog);
        handshakeWatchdog = setInterval(() => {
            if (writeChar) {
                let encoder = new TextEncoder();
                writeChar.writeValueWithoutResponse(encoder.encode("PING\n")).catch(()=>{});
            }
        }, 500);

    } catch (error) {
        console.error(error);
        statusText.innerText = "Status: Connection Failed or Cancelled.";
    }
});

// Function to handle incoming handshake and START the data stream
function handleHandshake(event) {
    let message = new TextDecoder('utf-8').decode(event.target.value).trim();
    console.log("Received: " + message);
    
    if (message.includes("HANDSHAKE")) {
        let hwChannel = message.split(":")[1];
        
        if (hwChannel === channelSelect.value || channelSelect.value === "DEBUG") {
            // >>> ADD THIS LINE TO STOP PINGING <<<
            if (handshakeWatchdog) clearInterval(handshakeWatchdog);
            // Hide overlay
            if (connectOverlay) connectOverlay.style.display = 'none'; // Success! Reveal the HUD!
            // Reveal the Settings & Fullscreen buttons
            const gameControls = document.getElementById('gameControls');
            if (gameControls) gameControls.style.display = 'flex';
            requestAnimationFrame(applyResponsiveLayout);
            // --- START THE HEARTBEAT AT 50ms ---
            if (heartbeatInterval) clearInterval(heartbeatInterval);
            heartbeatInterval = setInterval(sendControllerData, 50); 
            
        } else {
            statusText.innerText = `Error: App expected Ch ${channelSelect.value}, got Ch ${hwChannel}`;
        }
    }
}

// ==========================================
// BLE TRANSMITTER FUNCTION (Runs every 50ms)
// ==========================================
function sendControllerData() {
    if (typeof writeChar !== 'undefined' && writeChar) {
        
        const currentPayloadStr = ps2Data.slice(1).join(',');
        const bleStatusText = document.getElementById('bleStatusText'); 
        
        // Define the exact "Idle" state of the controller
        const isIdle = (
            ps2Data[3] === 0xFF && 
            ps2Data[4] === 0xFF && 
            ps2Data[5] === 0x80 && 
            ps2Data[6] === 0x80 && 
            ps2Data[7] === 0x80 && 
            ps2Data[8] === 0x80
        );

        // Trigger ONLY if data changed, OR if we are actively holding a button/stick
        if (currentPayloadStr !== lastPayloadStr || !isIdle) {
            
            // 1. Keep the Watchdog fed!
            ps2Data[0]++;
            if (ps2Data[0] === 0x00) ps2Data[0] = 0x01; 
            
            lastPayloadStr = currentPayloadStr;
            
            // 2. Format and Send over BLE
            let hexString = Array.from(ps2Data).map(b => b.toString(16).toUpperCase().padStart(2, '0')).join('');
            hexString += '\n';
            let encoder = new TextEncoder();
            
            writeChar.writeValueWithoutResponse(encoder.encode(hexString))
                .catch(err => {
                    if (err.name !== 'NetworkError') console.warn("BLE Write Error:", err);
                });
            
            // 3. Update HUD to Transmitting
            if (bleStatusText) {
                bleStatusText.innerText = "*Transmitting";
                bleStatusText.style.color = "#00e5ff"; 
            }
            
            // 4. Reset the Sleep Timer
            clearTimeout(bleSleepTimer);
            bleSleepTimer = setTimeout(() => {
                if (bleStatusText) {
                    bleStatusText.innerText = "*BLE sleeping";
                    bleStatusText.style.color = "#ff3d71"; 
                }
            }, 150);
        }
    }
}

// ==========================================
// 3. GLOBAL VARIABLES & GAMEPAD LOGIC
// ==========================================
// IT MUST BE A Uint8Array, NOT JUST []
let ps2Data = new Uint8Array([0xFF, 0x73, 0x5A, 0xFF, 0xFF, 0x80, 0x80, 0x80, 0x80]);

// NEW: Variables to give touchscreen priority
let isLeftDragging = false;
let isRightDragging = false;

// FIXED: Brought back missing Gamepad variables
const DEADZONE = 0.15; 
let prevGamepadBtns = {};

function pollGamepad() {
    try {
        const gamepads = navigator.getGamepads();
        const gp = gamepads[0];
        
        if (gp) {
            const modeText = document.getElementById('modeText');
            if (modeText && !modeText.textContent.includes("HYBRID")) {
                modeText.textContent = "Mode: 0x73 HYBRID (XBOX)";
                modeText.style.color = "#00ff7f"; 
            }

            if (typeof ps2Data === 'undefined') return; 

            // --- JOYSTICK LOGIC (Physical to Virtual) ---
            if (!isLeftDragging) {
                let lx = Math.abs(gp.axes[0]) > DEADZONE ? gp.axes[0] : 0;
                let ly = Math.abs(gp.axes[1]) > DEADZONE ? gp.axes[1] : 0;
                ps2Data[7] = Math.round(((lx + 1) / 2) * 255); 
                ps2Data[8] = Math.round(((ly + 1) / 2) * 255);
            }

            if (!isRightDragging) {
                let rx = Math.abs(gp.axes[2]) > DEADZONE ? gp.axes[2] : 0;
                let ry = Math.abs(gp.axes[3]) > DEADZONE ? gp.axes[3] : 0;
                ps2Data[5] = Math.round(((rx + 1) / 2) * 255);
                ps2Data[6] = Math.round(((ry + 1) / 2) * 255);
            }

            // --- BUTTON LOGIC ---
            const mappings = [
                { gpIdx: 12, byte: 3, mask: 0x10, name: 'UP' },
                { gpIdx: 13, byte: 3, mask: 0x40, name: 'DOWN' },
                { gpIdx: 14, byte: 3, mask: 0x80, name: 'LEFT' },
                { gpIdx: 15, byte: 3, mask: 0x20, name: 'RIGHT' },
                { gpIdx: 0, byte: 4, mask: 0x40, name: 'CRS' },   
                { gpIdx: 1, byte: 4, mask: 0x20, name: 'CRC' },   
                { gpIdx: 2, byte: 4, mask: 0x80, name: 'SQ' },    
                { gpIdx: 3, byte: 4, mask: 0x10, name: 'TRI' },   
                { gpIdx: 4, byte: 4, mask: 0x04, name: 'L1' },    
                { gpIdx: 5, byte: 4, mask: 0x08, name: 'R1' },    
                { gpIdx: 6, byte: 4, mask: 0x01, name: 'L2' },    
                { gpIdx: 7, byte: 4, mask: 0x02, name: 'R2' },    
                { gpIdx: 8, byte: 3, mask: 0x01, name: 'SELECT' },
                { gpIdx: 9, byte: 3, mask: 0x08, name: 'START' },
                { gpIdx: 10, byte: 3, mask: 0x02, name: 'L3' },
                { gpIdx: 11, byte: 3, mask: 0x04, name: 'R3' }
            ];

            mappings.forEach(m => {
                const rawBtn = gp.buttons[m.gpIdx];
                if (rawBtn === undefined) return; 

                const isPressed = typeof rawBtn === "object" ? rawBtn.pressed : rawBtn > 0;
                const wasPressed = prevGamepadBtns[m.gpIdx];

                if (isPressed && !wasPressed) {
                    ps2Data[m.byte] &= ~m.mask; 
                    safeHighlightBtn(m.name, true);
                    prevGamepadBtns[m.gpIdx] = true;
                    if (gp.vibrationActuator) gp.vibrationActuator.playEffect("dual-rumble", { startDelay: 0, duration: 100, weakMagnitude: 0.5, strongMagnitude: 0.5 }).catch(() => {});
                } else if (!isPressed && wasPressed) {
                    ps2Data[m.byte] |= m.mask;
                    safeHighlightBtn(m.name, false);
                    prevGamepadBtns[m.gpIdx] = false;
                }
            });

        } // <--- THIS BRACKET CLOSES THE "if (gp)" BLOCK

        // >>> CRITICAL FIX: Now it is safely OUTSIDE! <<<
        // This will run 60 times a second, even if no gamepad is connected.
        updateHexDisplay(); 

    } catch (error) {
        console.warn("Gamepad poll error", error);
    }
    requestAnimationFrame(pollGamepad); 
}

// ==========================================
// 4. SETTINGS MENU, RESPONSIVE LAYOUT & EDIT MODE
// ==========================================
const gameControlsEl = document.getElementById('gameControls');
const settingsToggleBtn = document.getElementById('settingsToggleBtn');
const settingsMenu = document.getElementById('settingsMenu');
const editLayoutBtn = document.getElementById('editLayoutBtn');
const resetLayoutBtn = document.getElementById('resetLayoutBtn');
const dismissPortraitBtn = document.getElementById('dismissPortraitBtn');
const workspaceEl = document.getElementById('workspace');

const LAYOUT_STORAGE_KEY = 'elvira_hud_layout_v1';
const DEFAULT_LAYOUT = {
    'group-l1l2':    { nx: 0.12, ny: 0.02, scale: 1.0 },
    'group-r1r2':    { nx: 0.88, ny: 0.02, scale: 1.0 },
    'group-hudpdf':  { nx: 0.50, ny: 0.01, scale: 1.0 },
    'group-rawdata': { nx: 0.50, ny: 0.18, scale: 0.95 },
    'group-meta':    { nx: 0.50, ny: 0.44, scale: 1.0 },
    'group-dpad':    { nx: 0.02, ny: 0.44, scale: 0.95 },
    'group-actions': { nx: 0.98, ny: 0.44, scale: 0.95 },
    'group-ljoy':    { nx: 0.30, ny: 0.96, scale: 0.90 },
    'group-rjoy':    { nx: 0.70, ny: 0.96, scale: 0.90 }
};

function clamp(val, min, max) {
    return Math.min(Math.max(val, min), max);
}

function cloneDefaultLayout() {
    const copy = {};
    Object.keys(DEFAULT_LAYOUT).forEach(id => {
        copy[id] = { ...DEFAULT_LAYOUT[id] };
    });
    return copy;
}

function loadLayoutState() {
    const base = cloneDefaultLayout();
    try {
        const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
        if (!raw) return base;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
            Object.keys(base).forEach(id => {
                const entry = parsed[id];
                if (entry && typeof entry === 'object') {
                    const nx = Number(entry.nx);
                    const ny = Number(entry.ny);
                    const scale = Number(entry.scale);
                    if (Number.isFinite(nx)) base[id].nx = clamp(nx, 0, 1);
                    if (Number.isFinite(ny)) base[id].ny = clamp(ny, 0, 1);
                    if (Number.isFinite(scale)) base[id].scale = clamp(scale, 0.55, 1.8);
                }
            });
        }
    } catch (err) {
        console.warn("Failed to load layout:", err);
    }
    return base;
}

function saveLayoutState() {
    try {
        localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layoutState));
    } catch (err) {
        console.warn("Failed to save layout:", err);
    }
}

let layoutState = loadLayoutState();

function positionGroup(el) {
    if (!workspaceEl || !el) return;
    const id = el.id;
    const state = layoutState[id];
    if (!state) return;

    const w = workspaceEl.clientWidth;
    const h = workspaceEl.clientHeight;
    if (w <= 0 || h <= 0) return;

    const availW = Math.max(0, w - el.offsetWidth);
    const availH = Math.max(0, h - el.offsetHeight);
    state.nx = clamp(state.nx, 0, 1);
    state.ny = clamp(state.ny, 0, 1);

    el.style.left = `${(state.nx * availW).toFixed(2)}px`;
    el.style.top = `${(state.ny * availH).toFixed(2)}px`;
}

function applyResponsiveLayout() {
    if (!workspaceEl) return;
    const w = workspaceEl.clientWidth;
    const h = workspaceEl.clientHeight;
    if (w <= 0 || h <= 0) return;

    const scaleFactor = clamp(Math.min(w / 1000, h / 470), 0.48, 1.45);
    document.documentElement.style.setProperty('--scale-factor', scaleFactor.toFixed(4));

    const groups = workspaceEl.querySelectorAll('.ui-group');
    // Pass 1: apply each group's local scale so offsetWidth/offsetHeight reflect final size
    groups.forEach(el => {
        const state = layoutState[el.id];
        if (!state) return;
        state.scale = clamp(state.scale, 0.55, 1.8);
        el.style.setProperty('--local-scale', state.scale.toFixed(3));
    });

    // Pass 2: position every group cleanly inside the workspace bounds
    groups.forEach(el => {
        positionGroup(el);
    });
}

function setupEditInteractions() {
    if (!workspaceEl) return;
    const groups = workspaceEl.querySelectorAll('.ui-group');

    groups.forEach(el => {
        const id = el.id;
        if (!layoutState[id]) return;

        // Dragging via handle or anywhere on the group while in edit-mode
        let dragState = null;
        const onDragStart = (e) => {
            if (!document.body.classList.contains('edit-mode')) return;
            if (e.target.closest('.resize-handle')) return;
            e.preventDefault();
            e.stopPropagation();

            const target = e.currentTarget;
            try { target.setPointerCapture(e.pointerId); } catch (_) {}

            dragState = {
                pointerId: e.pointerId,
                target,
                startX: e.clientX,
                startY: e.clientY,
                startLeft: parseFloat(el.style.left) || el.offsetLeft,
                startTop: parseFloat(el.style.top) || el.offsetTop
            };
        };

        const onDragMove = (e) => {
            if (!dragState || e.pointerId !== dragState.pointerId) return;
            e.preventDefault();

            const w = workspaceEl.clientWidth;
            const h = workspaceEl.clientHeight;
            const availW = Math.max(0, w - el.offsetWidth);
            const availH = Math.max(0, h - el.offsetHeight);

            const nextLeft = clamp(dragState.startLeft + (e.clientX - dragState.startX), 0, availW);
            const nextTop = clamp(dragState.startTop + (e.clientY - dragState.startY), 0, availH);

            el.style.left = `${nextLeft.toFixed(2)}px`;
            el.style.top = `${nextTop.toFixed(2)}px`;

            layoutState[id].nx = availW > 0 ? nextLeft / availW : 0;
            layoutState[id].ny = availH > 0 ? nextTop / availH : 0;
        };

        const onDragEnd = (e) => {
            if (!dragState || e.pointerId !== dragState.pointerId) return;
            try { dragState.target.releasePointerCapture(e.pointerId); } catch (_) {}
            dragState = null;
            saveLayoutState();
        };

        el.addEventListener('pointerdown', onDragStart);
        el.addEventListener('pointermove', onDragMove);
        el.addEventListener('pointerup', onDragEnd);
        el.addEventListener('pointercancel', onDragEnd);
        el.addEventListener('lostpointercapture', onDragEnd);

        // Resizing via corner handle
        const resizeHandle = el.querySelector('.resize-handle');
        if (resizeHandle) {
            let resizeState = null;

            resizeHandle.addEventListener('pointerdown', (e) => {
                if (!document.body.classList.contains('edit-mode')) return;
                e.preventDefault();
                e.stopPropagation();

                try { resizeHandle.setPointerCapture(e.pointerId); } catch (_) {}
                resizeState = {
                    pointerId: e.pointerId,
                    startX: e.clientX,
                    startY: e.clientY,
                    startScale: layoutState[id].scale
                };
            });

            resizeHandle.addEventListener('pointermove', (e) => {
                if (!resizeState || e.pointerId !== resizeState.pointerId) return;
                e.preventDefault();
                e.stopPropagation();

                const delta = ((e.clientX - resizeState.startX) + (e.clientY - resizeState.startY)) / 240;
                const nextScale = clamp(resizeState.startScale + delta, 0.55, 1.8);
                layoutState[id].scale = nextScale;
                el.style.setProperty('--local-scale', nextScale.toFixed(3));
                positionGroup(el);
            });

            const onResizeEnd = (e) => {
                if (!resizeState || e.pointerId !== resizeState.pointerId) return;
                e.stopPropagation();
                try { resizeHandle.releasePointerCapture(e.pointerId); } catch (_) {}
                resizeState = null;
                saveLayoutState();
            };

            resizeHandle.addEventListener('pointerup', onResizeEnd);
            resizeHandle.addEventListener('pointercancel', onResizeEnd);
            resizeHandle.addEventListener('lostpointercapture', onResizeEnd);
        }
    });
}

setupEditInteractions();
applyResponsiveLayout();
window.addEventListener('resize', applyResponsiveLayout);
window.addEventListener('orientationchange', () => {
    setTimeout(applyResponsiveLayout, 80);
});
if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(applyResponsiveLayout).catch(() => {});
}

if (settingsToggleBtn) {
    settingsToggleBtn.addEventListener('click', () => {
        settingsMenu.classList.toggle('active');
    });
}

document.addEventListener('pointerdown', (e) => {
    if (!settingsMenu || !settingsMenu.classList.contains('active')) return;
    if (gameControlsEl && gameControlsEl.contains(e.target)) return;
    settingsMenu.classList.remove('active');
}, true);

if (editLayoutBtn) {
    editLayoutBtn.addEventListener('click', () => {
        document.body.classList.toggle('edit-mode');
        if (document.body.classList.contains('edit-mode')) {
            editLayoutBtn.style.background = "rgba(0, 229, 255, 0.3)";
            editLayoutBtn.innerText = "FINISH EDITING";
        } else {
            editLayoutBtn.style.background = "transparent";
            editLayoutBtn.innerText = "EDIT LAYOUT";
            settingsMenu.classList.remove('active');
            saveLayoutState();
        }
        applyResponsiveLayout();
    });
}

if (resetLayoutBtn) {
    resetLayoutBtn.addEventListener('click', () => {
        try {
            localStorage.removeItem(LAYOUT_STORAGE_KEY);
        } catch (err) {
            console.warn("Failed to clear saved layout:", err);
        }
        layoutState = cloneDefaultLayout();
        applyResponsiveLayout();
    });
}

if (dismissPortraitBtn) {
    dismissPortraitBtn.addEventListener('click', () => {
        document.body.classList.add('allow-portrait');
        requestAnimationFrame(applyResponsiveLayout);
    });
}

// ==========================================
// 5. TOUCH EVENTS & HEX RAW DATA MAPPING
// ==========================================

// FIXED: Names now match your HTML tags and Gamepad bindings perfectly
const PS2_MASKS = {
    'SELECT': { byte: 3, mask: 0x01 }, 'L3': { byte: 3, mask: 0x02 }, 'R3': { byte: 3, mask: 0x04 }, 'START': { byte: 3, mask: 0x08 },
    'UP': { byte: 3, mask: 0x10 }, 'RIGHT': { byte: 3, mask: 0x20 }, 'DOWN': { byte: 3, mask: 0x40 }, 'LEFT': { byte: 3, mask: 0x80 },
    'L2': { byte: 4, mask: 0x01 }, 'R2': { byte: 4, mask: 0x02 }, 'L1': { byte: 4, mask: 0x04 }, 'R1': { byte: 4, mask: 0x08 },
    'TRI': { byte: 4, mask: 0x10 }, 'CRC': { byte: 4, mask: 0x20 }, 'CRS': { byte: 4, mask: 0x40 }, 'SQ': { byte: 4, mask: 0x80 }
};

// --- NEW VARIABLES FOR BLE SLEEP & HEADER LOGIC ---
// let lastPayloadStr = "";
// let bleSleepTimer = null;

function updateHexDisplay() {
    // 1. Update the main RAW DATA display at the bottom
    for (let i = 0; i < 9; i++) {
        const el = document.getElementById('byte' + i);
        if (el) {
            const newHex = '0x' + ps2Data[i].toString(16).toUpperCase().padStart(2, '0');
            if (el.innerText !== newHex) {
                el.innerText = newHex;
                el.classList.add('changed');
                setTimeout(() => el.classList.remove('changed'), 150);
            }
        }
    }

    // 2. Update the X and Y text values under the Joysticks
    const leftStickVal = document.getElementById('leftStickVal');
    const rightStickVal = document.getElementById('rightStickVal');
    
    if (leftStickVal) leftStickVal.innerText = `X:${ps2Data[7].toString(16).toUpperCase().padStart(2, '0')} Y:${ps2Data[8].toString(16).toUpperCase().padStart(2, '0')}`;
    if (rightStickVal) rightStickVal.innerText = `X:${ps2Data[5].toString(16).toUpperCase().padStart(2, '0')} Y:${ps2Data[6].toString(16).toUpperCase().padStart(2, '0')}`;

    // 3. Update the visual joysticks on the screen
    safeMirrorStick('leftThumb', (ps2Data[7] / 255) * 2 - 1, (ps2Data[8] / 255) * 2 - 1);
    safeMirrorStick('rightThumb', (ps2Data[5] / 255) * 2 - 1, (ps2Data[6] / 255) * 2 - 1);
}
updateHexDisplay(); 

const allButtons = document.querySelectorAll('.btn-action, .dpad-btn, .shoulder-btn, .meta-btn, .stick-label-btn');

allButtons.forEach(btn => {
    let activePointerId = null;

    const releaseBtn = (e) => {
        if (activePointerId === null || (e && e.pointerId !== activePointerId)) return;
        const pid = activePointerId;
        activePointerId = null;
        try {
            if (btn.hasPointerCapture && btn.hasPointerCapture(pid)) {
                btn.releasePointerCapture(pid);
            }
        } catch (_) {}
        btn.classList.remove('active');

        const btnName = (btn.getAttribute('data-btn') || '').toUpperCase();
        const maskInfo = PS2_MASKS[btnName];
        if (maskInfo) {
            ps2Data[maskInfo.byte] |= maskInfo.mask;
            updateHexDisplay();
        }
    };

    btn.addEventListener('pointerdown', (e) => {
        if (document.body.classList.contains('edit-mode')) return;
        if (activePointerId !== null) return;
        e.preventDefault();
        activePointerId = e.pointerId;
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
        btn.classList.add('active');

        // Convert the HTML tag to UPPERCASE just in case
        const btnName = (btn.getAttribute('data-btn') || '').toUpperCase();
        const maskInfo = PS2_MASKS[btnName];
        if (maskInfo) {
            ps2Data[maskInfo.byte] &= ~maskInfo.mask;
            updateHexDisplay();
        }
    });

    btn.addEventListener('pointerup', releaseBtn);
    btn.addEventListener('pointercancel', releaseBtn);
    btn.addEventListener('lostpointercapture', releaseBtn);
});

function setupJoystick(zoneId, thumbId) {
    const zone = document.getElementById(zoneId);
    if (!zone) return;

    let activePointerId = null;

    zone.addEventListener('pointerdown', (e) => {
        if (document.body.classList.contains('edit-mode')) return;
        if (activePointerId !== null) return;
        e.preventDefault();
        activePointerId = e.pointerId;
        try { zone.setPointerCapture(e.pointerId); } catch (_) {}

        if (zoneId === 'leftStickZone') isLeftDragging = true;
        if (zoneId === 'rightStickZone') isRightDragging = true;
        updateStick(e);
    });

    zone.addEventListener('pointermove', (e) => {
        if (e.pointerId !== activePointerId) return;
        e.preventDefault();
        updateStick(e);
    });

    const releaseStick = (e) => {
        if (activePointerId === null || e.pointerId !== activePointerId) return;
        const pid = activePointerId;
        activePointerId = null;
        try {
            if (zone.hasPointerCapture && zone.hasPointerCapture(pid)) {
                zone.releasePointerCapture(pid);
            }
        } catch (_) {}

        if (zoneId === 'leftStickZone') {
            isLeftDragging = false;
            ps2Data[7] = 128;
            ps2Data[8] = 128;
        }
        if (zoneId === 'rightStickZone') {
            isRightDragging = false;
            ps2Data[5] = 128;
            ps2Data[6] = 128;
        }
        updateHexDisplay(); // This snaps it back to center instantly
    };

    zone.addEventListener('pointerup', releaseStick);
    zone.addEventListener('pointercancel', releaseStick);
    zone.addEventListener('lostpointercapture', releaseStick);

    function updateStick(e) {
        // Stop calculating if this specific joystick isn't being dragged
        if (zoneId === 'leftStickZone' && !isLeftDragging) return;
        if (zoneId === 'rightStickZone' && !isRightDragging) return;

        const rect = zone.getBoundingClientRect();
        const maxRadius = rect.width / 2;
        if (maxRadius <= 0) return;

        const centerX = rect.left + maxRadius;
        const centerY = rect.top + maxRadius;

        let dx = e.clientX - centerX;
        let dy = e.clientY - centerY;
        const distance = Math.sqrt(dx * dx + dy * dy);

        if (distance > maxRadius) {
            dx = (dx / distance) * maxRadius;
            dy = (dy / distance) * maxRadius;
        }

        let hexValX = Math.round(((dx + maxRadius) / (maxRadius * 2)) * 255);
        let hexValY = Math.round(((dy + maxRadius) / (maxRadius * 2)) * 255);

        if (zoneId === 'leftStickZone') { ps2Data[7] = hexValX; ps2Data[8] = hexValY; }
        if (zoneId === 'rightStickZone') { ps2Data[5] = hexValX; ps2Data[6] = hexValY; }

        updateHexDisplay(); // Updates the array AND visually moves the stick!
    }
}

setupJoystick('leftStickZone', 'leftThumb');
setupJoystick('rightStickZone', 'rightThumb');

requestAnimationFrame(pollGamepad);

// Safe Visual Helpers
function safeMirrorStick(thumbId, axisX, axisY) {
    const thumb = document.getElementById(thumbId);
    if (!thumb) return;

    const zone = thumb.parentElement;
    const maxTravel = (zone && zone.clientWidth > 0)
        ? Math.max(0, (zone.clientWidth - thumb.offsetWidth) / 2)
        : 40;
    thumb.style.transform = `translate(calc(-50% + ${axisX * maxTravel}px), calc(-50% + ${axisY * maxTravel}px))`;

    // Check if there is a parent element to apply the glow to
    if (zone && zone.classList) {
        // We use 0.05 to ignore tiny floating point math errors
        if (Math.abs(axisX) > 0.05 || Math.abs(axisY) > 0.05) {
            zone.classList.add('active');
        } else {
            zone.classList.remove('active');
        }
    }
}

function safeHighlightBtn(buttonName, isPressed) {
    // Notice the " i]" at the end of the query. This ignores uppercase/lowercase differences!
    const btnEl = document.querySelector(`[data-btn="${buttonName}" i]`);
    
    if (!btnEl) return; 
    
    if (isPressed) {
        btnEl.classList.add('active'); 
    } else {
        btnEl.classList.remove('active');
    }
}