/**
 * Hash Collision Lab - Main JavaScript
 * Worker管理、UI制御、実験フェーズ実行
 */

// ========================================
// DOM Elements
// ========================================
const btnStart = document.getElementById('btn-start');
const btnCancel = document.getElementById('btn-cancel');
const progressBar = document.querySelector('.progress-bar');
const progressLabel = document.querySelector('.progress-label');
const progressContainer = document.querySelector('.progress-container');
const liveLog = document.getElementById('live-log');
const collisionTrialsEl = document.getElementById('collision-trials');
const preimageTrialsEl = document.getElementById('preimage-trials');

// ========================================
// Constants
// ========================================
const PHASES = [
    { type: 'collision', bits: 8, trials: 200 },
    { type: 'collision', bits: 16, trials: 100 },
    { type: 'collision', bits: 24, trials: 30 },
    { type: 'preimage', bits: 8, trials: 200 },
    { type: 'preimage', bits: 16, trials: 50 },
    { type: 'preimage', bits: 24, trials: 5 }
];

// ========================================
// State Management
// ========================================
let worker = null;
let currentPhaseIndex = 0;
let isRunning = false;
let isCancelled = false;
let results = {
    collision: { 8: [], 16: [], 24: [] },
    preimage: { 8: [], 16: [], 24: [] }
};

// ========================================
// Worker Management
// ========================================
function initWorker() {
    // Terminate existing worker if any
    if (worker) {
        worker.terminate();
    }
    // Use import.meta.url to resolve worker path for GitHub Pages subpaths
    const workerUrl = new URL('js/worker.js', import.meta.url);
    worker = new Worker(workerUrl);
    setupWorkerMessageHandler();
}

function setupWorkerMessageHandler() {
    worker.onmessage = function(e) {
        const msg = e.data;
        
        switch (msg.type) {
            case 'trialResult':
                handleTrialResult(msg);
                break;
            case 'progress':
                handleProgress(msg);
                break;
            case 'done':
                handleExperimentDone(msg);
                break;
            case 'cancelled':
                handleCancelled(msg);
                break;
            case 'error':
                handleError(msg);
                break;
        }
    };

    worker.onerror = function(e) {
        handleError({ message: e.message });
    };
}

// ========================================
// Message Handlers
// ========================================
function handleTrialResult(msg) {
    // Store result
    const { experimentType, bits, trialIndex, count } = msg;
    results[experimentType][bits].push(count);

    // Update live log
    addLogEntry(msg);

    // Update chart stub (will be implemented in Step 4)
    updateChart();
}

function handleProgress(msg) {
    const { hashesComputed, hashesExpected, experimentType } = msg;
    const progressPercent = Math.min(100, Math.round((hashesComputed / hashesExpected) * 100));
    
    // Update progress bar
    progressBar.style.width = `${progressPercent}%`;
    
    // Update progress container aria
    progressContainer.setAttribute('aria-valuenow', progressPercent);
    
    // Update label
    const phase = PHASES[currentPhaseIndex];
    progressLabel.textContent = `${experimentType} ${phase.bits}bit: ${hashesComputed.toLocaleString()} / ${hashesExpected.toLocaleString()}`;
    
    // Change progress bar color based on experiment type
    if (experimentType === 'collision') {
        progressBar.style.background = 'linear-gradient(90deg, var(--color-accent-1), var(--color-accent-1))';
    } else {
        progressBar.style.background = 'linear-gradient(90deg, var(--color-accent-2), var(--color-accent-2))';
    }
}

function handleExperimentDone(msg) {
    const phase = PHASES[currentPhaseIndex];
    addLogEntry({ 
        type: 'phaseComplete', 
        experimentType: msg.experimentType, 
        bits: msg.bits 
    });

    // Move to next phase
    currentPhaseIndex++;
    
    if (currentPhaseIndex < PHASES.length) {
        // Run next phase
        const nextPhase = PHASES[currentPhaseIndex];
        runPhase(nextPhase);
    } else {
        // All phases complete
        endExperiment();
    }
}

function handleCancelled(msg) {
    addLogEntry({ 
        type: 'cancelled', 
        experimentType: msg.experimentType, 
        bits: msg.bits,
        completedTrials: msg.completedTrials
    });
    endExperiment();
}

function handleError(msg) {
    addLogEntry({ type: 'error', message: msg.message });
    endExperiment();
}

// ========================================
// Experiment Execution
// ========================================
function runPhase(phase) {
    const { type, bits, trials } = phase;
    
    // Update progress label
    progressLabel.textContent = `${type} ${bits}bit: 実行中...`;
    
    // Send run command to worker
    worker.postMessage({
        command: 'run',
        type: type,
        bits: bits,
        trials: trials
    });
}

function startExperiment() {
    if (isRunning) return;

    // Reset state
    isRunning = true;
    isCancelled = false;
    currentPhaseIndex = 0;
    results = {
        collision: { 8: [], 16: [], 24: [] },
        preimage: { 8: [], 16: [], 24: [] }
    };

    // Clear live log
    clearLiveLog();
    
    // Update button states
    btnStart.disabled = true;
    btnCancel.disabled = false;

    // Reset progress bar
    progressBar.style.width = '0%';
    progressBar.style.background = '';
    progressLabel.textContent = '実験開始...';
    progressContainer.setAttribute('aria-valuenow', 0);

    // Initialize worker
    initWorker();

    // Start first phase
    runPhase(PHASES[0]);
}

function cancelExperiment() {
    if (!isRunning) return;

    isCancelled = true;
    isRunning = false;
    
    // Send cancel to worker
    if (worker) {
        worker.postMessage({ command: 'cancel' });
    }
    
    // Update button states
    btnStart.disabled = false;
    btnCancel.disabled = true;
}

function endExperiment() {
    isRunning = false;
    isCancelled = false;
    
    // Reset buttons
    btnStart.disabled = false;
    btnCancel.disabled = true;
    
    // Reset progress
    progressBar.style.width = '0%';
    progressLabel.textContent = '完了';
    progressContainer.setAttribute('aria-valuenow', 100);
    
    // Update chart stub
    updateChart();
}

// ========================================
// UI Helpers
// ========================================
function addLogEntry(msg) {
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    
    let text = '';
    
    switch (msg.type) {
        case 'trialResult':
            const theory = msg.experimentType === 'collision' 
                ? Math.round(1.25 * Math.pow(2, msg.bits / 2))
                : Math.pow(2, msg.bits);
            text = `[${msg.experimentType} ${msg.bits}bit] #${String(msg.trialIndex + 1).padStart(3, '0')}: ${msg.count.toLocaleString()}回（理論≈${theory.toLocaleString()}）`;
            break;
        
        case 'phaseComplete':
            text = `--- ${msg.experimentType} ${msg.bits}bit 完了 ---`;
            break;
        
        case 'cancelled':
            text = `! 実験中止: ${msg.experimentType} ${msg.bits}bit (完了: ${msg.completedTrials}試行)`;
            break;
        
        case 'error':
            text = `ERROR: ${msg.message}`;
            break;
    }
    
    entry.textContent = text;
    
    // Remove placeholder if exists
    const placeholder = liveLog.querySelector('.log-placeholder');
    if (placeholder) {
        placeholder.remove();
    }
    
    // Prepend entry (newest on top)
    liveLog.prepend(entry);
    
    // Limit to 200 entries
    while (liveLog.children.length > 200) {
        liveLog.removeChild(liveLog.lastChild);
    }
}

function clearLiveLog() {
    liveLog.innerHTML = '<div class="log-placeholder">実験を開始すると、ここにはライブログが表示されます</div>';
}

// ========================================
// Chart.js Stub (to be implemented in Step 4)
// ========================================
let chart = null;

function initChart() {
    // Stub: Chart initialization will be implemented in Step 4
    const ctx = document.getElementById('result-chart');
    if (ctx) {
        // Placeholder for Chart.js implementation
        // chart = new Chart(ctx, { ... });
    }
}

function updateChart() {
    // Stub: Chart update will be implemented in Step 4
    // if (chart) {
    //     chart.update();
    // }
}

// ========================================
// Event Listeners
// ========================================
function setupEventListeners() {
    btnStart.addEventListener('click', startExperiment);
    btnCancel.addEventListener('click', cancelExperiment);
}

// ========================================
// Initialize
// ========================================
document.addEventListener('DOMContentLoaded', function() {
    setupEventListeners();
    initChart();
    
    // Initialize progress container aria
    progressContainer.setAttribute('aria-valuemin', 0);
    progressContainer.setAttribute('aria-valuemax', 100);
    progressContainer.setAttribute('aria-valuenow', 0);
});
