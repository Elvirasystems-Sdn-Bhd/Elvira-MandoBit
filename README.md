# Elvira MandoBit — Virtual Controller HUD

Web Bluetooth **PS2 DualShock-style HUD virtual controller** for **BBC micro:bit** and **MOTION:BIT** robots. Control your robot directly from a touchscreen, mouse, or an optional physical USB/Bluetooth gamepad — no app install required.

## 🚀 1-Click Launch

**[▶ Open Elvira Virtual Controller](https://elvirasystems-sdn-bhd.github.io/Elvira-MandoBit/)**

| Resource | Link |
| --- | --- |
| **Live Virtual Controller (1-Click Launch)** | [https://elvirasystems-sdn-bhd.github.io/Elvira-MandoBit/](https://elvirasystems-sdn-bhd.github.io/Elvira-MandoBit/) |
| **Finished micro:bit MakeCode Project** | [https://makecode.microbit.org/S18995-22532-27879-98368](https://makecode.microbit.org/S18995-22532-27879-98368) |
| **MakeCode Extension URL (Copy & Paste)** | `https://github.com/Elvirasystems-Sdn-Bhd/pxt-elvira-mando` |

---

## Requirements

- **Hardware:**
  - **BBC micro:bit** (V2 recommended for stable Bluetooth LE)
  - **MOTION:BIT** motor driver board (the example MakeCode project drives motors `M1` and `M3`)
- **Device & Browser (Web Bluetooth API required):**
  - **Android** — Google Chrome
  - **Windows** — Google Chrome or Microsoft Edge
  - Bluetooth turned **ON** on your device
- **Optional — Physical Controller:**
  - Any standard USB or Bluetooth HID gamepad (e.g., Xbox, PlayStation, or generic controller) to enable **Hybrid Mode (`0x73 HYBRID`)**

> **Note:** iOS Safari does not natively support Web Bluetooth. Use Android or Windows with Chrome/Edge.

---

## Quick Start Guide

### Step 1 — Program Your micro:bit

Choose either the ready-to-use project or add the extension to your own project:

#### Option A: Use the Finished MakeCode Project (Fastest)
1. Open the finished project: [https://makecode.microbit.org/S18995-22532-27879-98368](https://makecode.microbit.org/S18995-22532-27879-98368)
2. Check the channel number in **`Start MandoBit on Channel 1`** inside the `on start` block (change it if multiple robots are running nearby).
3. Click **Download** to flash the program onto your BBC micro:bit.

#### Option B: Add the Extension to a New Project
1. Open [Microsoft MakeCode for micro:bit](https://makecode.microbit.org/) and create or open a project.
2. Click **Extensions** in the block toolbox.
3. Copy and paste this URL into the search bar and press **Enter**:
   ```text
   https://github.com/Elvirasystems-Sdn-Bhd/pxt-elvira-mando
   ```
4. Select the imported extension (**MandoBit** category will appear in the toolbox).
5. Place **`Start MandoBit on Channel 1`** inside your `on start` block, build your control logic, and click **Download**.

---

### Step 2 — Launch & Connect the Virtual Controller

1. Open **[Elvira Virtual Controller](https://elvirasystems-sdn-bhd.github.io/Elvira-MandoBit/)** in Chrome or Edge (hold mobile devices in **landscape** orientation).
2. In the channel dropdown, select the **same Channel (`1`–`10`)** set on your micro:bit.
   - To preview the UI without hardware, select **`DEBUG (Test UI / No BLE)`**.
3. Click **CONNECT TO CONTROLLER**.
4. Pick your **`BBC micro:bit`** from the browser's Bluetooth device picker and click **Pair / Connect**.
5. Once the handshake completes, the full HUD opens and begins streaming controller packets (`uint8_t[9]`) over Bluetooth LE.

---

### Step 3 — Controls & Features

#### On-Screen & HUD Controls
- **D-Pad**, **Action Buttons** (`△`, `▢`, `◯`, `✕`), **Shoulder Buttons** (`L1`, `L2`, `R1`, `R2`), **Meta Keys** (`SELECT`, `START`), and **Dual Analog Joysticks** with `L3` / `R3` buttons.
- Works with both **multi-touch** (Android/tablets) and **mouse** (Windows).
- Live **`RAW DATA — uint8_t[9]`** hex packet monitor displays `HDR`, `MODE`, `ACK`, `BTN1`, `BTN2`, `RX`, `RY`, `LX`, and `LY` in real time.

#### Optional Physical Gamepad (Hybrid Mode)
- Connect a USB or Bluetooth controller to your Android/Windows device and press any button.
- The HUD automatically switches to **`Mode: 0x73 HYBRID (XBOX)`**, mirroring physical stick and button inputs on screen and forwarding them to your micro:bit.

#### Settings Menu (Gear Icon — Top Left)
Tap the gear icon to open settings (tapping or clicking anywhere outside closes it automatically):
- **EDIT LAYOUT:** Drag any control group to reposition it and drag its bottom-right corner handle to resize it. Layout positions and sizes are saved automatically in your browser.
- **RESET LAYOUT:** Restores all controls to their default responsive positions and sizes.
- **FULLSCREEN:** Enters immersive fullscreen mode, locks landscape orientation (where supported), and keeps the screen awake.
- **EXIT APP:** Reloads back to the connection screen.

#### Default MakeCode Example Mapping (MOTION:BIT)
In the linked MakeCode project (`S18995-22532-27879-98368`):
- **Left Joystick Y** / **D-Pad Up & Down** → `throttle` (forward / reverse)
- **Left Joystick X** / **D-Pad Left & Right** → `spin` (turn in place)
- **Right Joystick X** → `corner` (smooth steering while moving)
- Outputs combined differential drive speed (`-255` to `255`) with deadzone filtering to **`M1`** (left) and **`M3`** (right) on **MOTION:BIT**.

---

## Troubleshooting

- **Can't find `BBC micro:bit` in the Bluetooth picker?**
  Make sure Bluetooth is enabled, the micro:bit is powered on with the MandoBit program flashed, and no other browser tab or phone is currently connected to it.
- **Handshake channel mismatch error?**
  Verify the channel selected in the web app dropdown matches the number inside `Start MandoBit on Channel ...` in MakeCode.
- **Rotate to Landscape screen appears on mobile?**
  Rotate your phone/tablet sideways for the best control layout, or tap **CONTINUE ANYWAY** to bypass the prompt.
- **Stale UI after an update?**
  Hard-refresh the page (`Ctrl+Shift+R` on Windows) so the updated service worker loads the latest files.
- **Install as an App (PWA):**
  On Chrome/Edge, use **Add to Home screen** / **Install app** to launch Elvira Virtual Controller in standalone fullscreen mode.
