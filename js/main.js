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
const bitButtons = document.querySelectorAll('.bit-btn');

// ========================================
// Constants
// ========================================
const BIT_VALUES = [8, 16, 24];

const PHASES = [
    { type: 'collision', bits: 8, trials: 200 },
    { type: 'collision', bits: 16, trials: 100 },
    { type: 'collision', bits: 24, trials: 30 },
    { type: 'preimage', bits: 8, trials: 200 },
    { type: 'preimage', bits: 16, trials: 30 },
    { type: 'preimage', bits: 24, trials: 1 }
];

// 24bit原像探索はコストが高いため複数 Worker に分散して探索する
// （コア数-1、最大6並列。メインスレッド用に1コアは残す）
const PARALLEL_WORKER_COUNT = Math.max(
    1,
    Math.min((navigator.hardwareConcurrency || 4) - 1, 6)
);

// ========================================
// State Management
// ========================================
let worker = null;
let currentPhaseIndex = 0;
let isRunning = false;
let isCancelled = false;
let selectedBits = 'all';
let activePhases = PHASES;
let parallelWorkers = [];
let currentParallelResolve = null;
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
    const workerUrl = new URL('worker.js', import.meta.url);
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
    const phase = activePhases[currentPhaseIndex];
    progressLabel.textContent = `${experimentType} ${phase.bits}bit: ${hashesComputed.toLocaleString()} / ${hashesExpected.toLocaleString()}`;
    
    // Change progress bar color based on experiment type
    if (experimentType === 'collision') {
        progressBar.style.background = 'linear-gradient(90deg, var(--color-accent-1), var(--color-accent-1))';
    } else {
        progressBar.style.background = 'linear-gradient(90deg, var(--color-accent-2), var(--color-accent-2))';
    }
}

function handleExperimentDone(msg) {
    addLogEntry({
        type: 'phaseComplete',
        experimentType: msg.experimentType,
        bits: msg.bits
    });

    // Move to next phase
    currentPhaseIndex++;

    if (currentPhaseIndex < activePhases.length) {
        // Run next phase
        const nextPhase = activePhases[currentPhaseIndex];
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
    let message = msg.message;
    if (!message) {
        message = location.protocol === 'file:'
            ? 'Web Worker を読み込めませんでした。file:// では動作しません。「python3 -m http.server」等でローカルサーバー経由で開いてください。'
            : 'Web Worker で不明なエラーが発生しました。';
    }
    addLogEntry({ type: 'error', message });
    endExperiment();
}

// ========================================
// Experiment Execution
// ========================================
function runPhase(phase) {
    const { type, bits, trials } = phase;

    // Update progress label
    progressLabel.textContent = `${type} ${bits}bit: 実行中...`;

    // 24bit原像探索は試行コストが高いため複数 Worker に分散して実行する
    if (type === 'preimage' && bits === 24) {
        runParallelPreimagePhase(phase);
        return;
    }

    // Send run command to worker
    worker.postMessage({
        command: 'run',
        type: type,
        bits: bits,
        trials: trials
    });
}

/**
 * 24bit原像探索を PARALLEL_WORKER_COUNT 個の Worker に分散して実行する。
 * 全 Worker が同じ target を共有し、いずれかが一致した時点で全体を打ち切る。
 * 通常の単一 Worker 経路と同じイベント（trialResult / done / cancelled）を
 * 発火させることで、以降のログ・グラフ更新処理をそのまま再利用する。
 */
function runParallelPreimageTrial(bits) {
    return new Promise(resolve => {
        const globalCap = (1 << bits) * 2;
        const target = Math.floor(Math.random() * (1 << bits));
        const workerCount = PARALLEL_WORKER_COUNT;
        const perWorkerCap = Math.ceil(globalCap / workerCount);
        const counts = new Array(workerCount).fill(0);
        let doneCount = 0;
        let settled = false;

        currentParallelResolve = resolve;
        parallelWorkers = [];

        function reportProgress() {
            const total = counts.reduce((sum, c) => sum + c, 0);
            handleProgress({
                hashesComputed: total,
                hashesExpected: globalCap,
                experimentType: 'preimage'
            });
        }

        function finish() {
            if (settled) return;
            settled = true;
            currentParallelResolve = null;
            parallelWorkers.forEach(w => w.terminate());
            parallelWorkers = [];
            const total = counts.reduce((sum, c) => sum + c, 0);
            resolve(Math.min(total, globalCap));
        }

        for (let i = 0; i < workerCount; i++) {
            const w = new Worker(new URL('worker.js', import.meta.url));
            parallelWorkers.push(w);
            w.onmessage = (e) => {
                const msg = e.data;
                if (msg.type === 'parallelProgress') {
                    counts[i] = msg.count;
                    reportProgress();
                } else if (msg.type === 'parallelDone') {
                    counts[i] = msg.count;
                    if (msg.found) {
                        finish();
                    } else {
                        doneCount++;
                        if (doneCount === workerCount) {
                            finish();
                        }
                    }
                }
            };
            w.postMessage({ command: 'preimageParallel', bits, target, maxAttempts: perWorkerCap });
        }
    });
}

async function runParallelPreimagePhase(phase) {
    const { bits, trials } = phase;
    for (let i = 0; i < trials; i++) {
        if (!isRunning) return;
        const count = await runParallelPreimageTrial(bits);
        if (!isRunning || count === -1) {
            handleCancelled({ experimentType: 'preimage', bits, completedTrials: i });
            return;
        }
        handleTrialResult({ type: 'trialResult', experimentType: 'preimage', bits, trialIndex: i, totalTrials: trials, count });
    }
    handleExperimentDone({ experimentType: 'preimage', bits });
}

function startExperiment() {
    if (isRunning) return;

    // Reset state
    isRunning = true;
    isCancelled = false;
    currentPhaseIndex = 0;
    activePhases = selectedBits === 'all'
        ? PHASES
        : PHASES.filter(phase => phase.bits === selectedBits);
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
    runPhase(activePhases[0]);
}

function cancelExperiment() {
    if (!isRunning) return;

    isCancelled = true;
    isRunning = false;

    // Send cancel to worker
    if (worker) {
        worker.postMessage({ command: 'cancel' });
    }

    // Tear down any active parallel preimage search
    parallelWorkers.forEach(w => w.terminate());
    parallelWorkers = [];
    if (currentParallelResolve) {
        const resolve = currentParallelResolve;
        currentParallelResolve = null;
        resolve(-1);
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
// Chart
// ========================================
let chart = null;

function collisionTheory(bits) {
    return 1.25 * Math.pow(2, bits / 2);
}

function preimageTheory(bits) {
    return Math.pow(2, bits);
}

function average(arr) {
    if (!arr.length) return null;
    return arr.reduce((sum, v) => sum + v, 0) / arr.length;
}

function initChart() {
    const ctx = document.getElementById('result-chart');
    if (!ctx || typeof Chart === 'undefined') return;

    chart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: BIT_VALUES.map(String),
            datasets: [
                {
                    label: '誕生日攻撃・実測',
                    data: BIT_VALUES.map(() => null),
                    borderColor: '#3b82f6',
                    backgroundColor: '#3b82f6',
                    pointRadius: 5,
                    showLine: true,
                    spanGaps: true
                },
                {
                    label: '誕生日攻撃・理論',
                    data: BIT_VALUES.map(collisionTheory),
                    borderColor: '#3b82f6',
                    borderDash: [6, 4],
                    pointRadius: 0,
                    fill: false
                },
                {
                    label: '原像攻撃・実測',
                    data: BIT_VALUES.map(() => null),
                    borderColor: '#ef4444',
                    backgroundColor: '#ef4444',
                    pointRadius: 5,
                    showLine: true,
                    spanGaps: true
                },
                {
                    label: '原像攻撃・理論',
                    data: BIT_VALUES.map(preimageTheory),
                    borderColor: '#ef4444',
                    borderDash: [6, 4],
                    pointRadius: 0,
                    fill: false
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    type: 'logarithmic',
                    title: { display: true, text: '試行回数' }
                },
                x: {
                    title: { display: true, text: 'ビット長' }
                }
            }
        }
    });
}

function updateChart() {
    if (!chart) return;

    chart.data.datasets[0].data = BIT_VALUES.map(bits => average(results.collision[bits]));
    chart.data.datasets[2].data = BIT_VALUES.map(bits => average(results.preimage[bits]));
    chart.update();
}

// ========================================
// Bit Selector
// ========================================
function selectBits(bits) {
    if (isRunning) return;

    selectedBits = bits;

    bitButtons.forEach(btn => {
        const btnBits = btn.dataset.bits === 'all' ? 'all' : Number(btn.dataset.bits);
        btn.setAttribute('aria-pressed', String(btnBits === bits));
    });
}

// ========================================
// Event Listeners
// ========================================
function setupEventListeners() {
    btnStart.addEventListener('click', startExperiment);
    btnCancel.addEventListener('click', cancelExperiment);

    bitButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const bits = btn.dataset.bits === 'all' ? 'all' : Number(btn.dataset.bits);
            selectBits(bits);
        });
    });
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
