// ==========================================
// 📌 1. 상수 및 출석 항목 설정
// ==========================================

const MAIN_ADMIN_ID = "seungki";
const CLAN_OPTIONS = ["도둑단", "바이트"];
const CLASS_OPTIONS = ["블러드스테인", "바이퍼", "카니지", "그림리퍼", "아카샤"];
const MANAGER_ROLES = ["메인 관리자", "마스터", "부마스터"];
const ATTENDANCE_DURATION_MS = 10 * 60 * 1000; // 10분
const STORAGE_KEY = "dokdo_state";
const HISTORY_STORAGE_KEY = "dokdo_attendance_history";
let attendanceHistoryList = [];
let editingAttendanceUser = null;

// 보스·콘텐츠가 추가되거나 바뀔 때 이 배열만 수정하면 화면과 기능이 자동 반영됩니다.
// 항목별 배점(points)을 수정하면 점수표에 자동 반영됩니다.
const ATTENDANCE_GROUPS = [
    {
        title: "게헨나 보스",
        icon: "flame",
        titleClass: "text-amber-500",
        items: [
            { key: "gehena_13_3rd", label: "☀️ 13시 3층전", btnText: "3층전 출석하기", points: 1, labelClass: "text-cyanAccent", openBtnClass: "bg-cyanAccent text-black" },
            { key: "gehena_13_end", label: "☀️ 13시 마무리", btnText: "마무리 출석하기", points: 1, labelClass: "text-cyanAccent", openBtnClass: "bg-cyanAccent text-black" },
            { key: "gehena_21_3rd", label: "🌙 21시 3층전", btnText: "3층전 출석하기", points: 1, labelClass: "text-amber-400", openBtnClass: "bg-amber-400 text-black" },
            { key: "gehena_21_end", label: "🌙 21시 마무리", btnText: "마무리 출석하기", points: 1, labelClass: "text-amber-400", openBtnClass: "bg-amber-400 text-black" }
        ]
    },
    {
        title: "토요일 보스",
        icon: "shield",
        titleClass: "text-emerald-400",
        items: [
            { key: "saturday_enoch", label: "에녹", btnText: "에녹 출석하기", points: 1, labelClass: "text-emerald-400", openBtnClass: "bg-emerald-400 text-black" },
            { key: "saturday_mashumid", label: "마슈미드", btnText: "마슈미드 출석하기", points: 1, labelClass: "text-emerald-400", openBtnClass: "bg-emerald-400 text-black" }
        ]
    },
    {
        title: "PVP",
        icon: "swords",
        titleClass: "text-purple-400",
        items: [
            { key: "pvp_taengtal", label: "쟁탈전", btnText: "쟁탈전 출석하기", points: 1, labelClass: "text-purple-400", openBtnClass: "bg-purple-400 text-black" },
            { key: "pvp_jeomryeong", label: "점령전", btnText: "점령전 출석하기", points: 1, labelClass: "text-purple-400", openBtnClass: "bg-purple-400 text-black" },
            { key: "pvp_vcc", label: "VCC", btnText: "VCC 출석하기", points: 1, labelClass: "text-purple-400", openBtnClass: "bg-purple-400 text-black", fullWidth: true }
        ]
    },
    {
        title: "클랜 활동",
        icon: "users",
        titleClass: "text-teal-400",
        items: [
            { key: "clan_mission", label: "클랜임무", btnText: "클랜임무 출석하기", points: 1, labelClass: "text-teal-400", openBtnClass: "bg-teal-400 text-black" },
            { key: "clan_guardian", label: "클랜수호", btnText: "클랜수호 출석하기", points: 1, labelClass: "text-teal-400", openBtnClass: "bg-teal-400 text-black" }
        ]
    }
];

const ATTENDANCE_ITEMS = ATTENDANCE_GROUPS.flatMap(group => group.items);
const ATTENDANCE_MAP = Object.fromEntries(ATTENDANCE_ITEMS.map(item => [item.key, item]));

let currentUser = null;

function createInitialState() {
    const base = typeof clanData !== "undefined" ? clanData : {};
    return {
        members: Array.isArray(base.members) ? [...base.members] : [],
        notices: Array.isArray(base.notices) ? [...base.notices] : [],
        attendance: base.attendance && typeof base.attendance === "object" ? { ...base.attendance } : {},
        attendanceSessions: base.attendanceSessions && typeof base.attendanceSessions === "object" ? { ...base.attendanceSessions } : {},
        accounts: base.accounts && typeof base.accounts === "object" ? { ...base.accounts } : {},
        attendanceConfigs: base.attendanceConfigs && typeof base.attendanceConfigs === "object" ? { ...base.attendanceConfigs } : {},
        lastAttendanceResetAt: base.lastAttendanceResetAt || null
    };
}

let state = createInitialState();


// ==========================================
// 📌 2. 공통 유틸리티
// ==========================================

async function sha256(str) {
    const buffer = new TextEncoder().encode(str);
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    return Array.from(new Uint8Array(hashBuffer))
        .map(b => b.toString(16).padStart(2, "0"))
        .join("");
}

function escapeHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function isManager(user = currentUser) {
    return !!(user && MANAGER_ROLES.includes(user.role));
}

function getVisibleMembers() {
    return (state.members || []).filter(m => m.username !== MAIN_ADMIN_ID);
}

function ensureStateIntegrity() {
    state = state || createInitialState();
    state.members = Array.isArray(state.members) ? state.members : [];
    state.notices = Array.isArray(state.notices) ? state.notices : [];
    state.attendance = state.attendance && typeof state.attendance === "object" ? state.attendance : {};
    state.attendanceSessions = state.attendanceSessions && typeof state.attendanceSessions === "object" ? state.attendanceSessions : {};
    state.accounts = state.accounts && typeof state.accounts === "object" ? state.accounts : {};
    state.attendanceConfigs = state.attendanceConfigs && typeof state.attendanceConfigs === "object" ? state.attendanceConfigs : {};
    state.lastAttendanceResetAt = typeof state.lastAttendanceResetAt === "number" ? state.lastAttendanceResetAt : null;

    // 메인 관리자 계정(로그인·권한용)은 유지하되, 클랜원 명단에서는 제외
    state.accounts[MAIN_ADMIN_ID] = {
        class: "블러드스테인",
        cp: 999999,
        ...state.accounts[MAIN_ADMIN_ID],
        role: "메인 관리자"
    };

    state.members = state.members.filter(m => m.username !== MAIN_ADMIN_ID);
}


// ==========================================
// 📌 3. 초기화 및 Firebase 실시간 동기화
// ==========================================

function loadLocalState() {
    const localData = localStorage.getItem(STORAGE_KEY);
    if (!localData) return;
    try {
        const parsed = JSON.parse(localData);
        state = { ...state, ...parsed };
    } catch (e) {
        console.error("로컬 데이터 로드 실패:", e);
    }
}

// 전체 상태 저장 (회원 삭제·공지 변경 등 전체 구조 반영 시 사용)
function saveStateToFirestore() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

    if (window.setDoc && window.dbDocRef) {
        window.setDoc(window.dbDocRef, state).catch(err => {
            console.error("Firestore 저장 실패 (로컬에 백업됨):", err);
        });
    }
}

// 부분 병합 저장 (동시 출석 시 다른 클랜원의 기록 덮어쓰기 방지)
function savePartialState(partialData) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

    if (window.setDoc && window.dbDocRef) {
        window.setDoc(window.dbDocRef, partialData, { merge: true }).catch(err => {
            console.error("Firestore 부분 저장 실패 (로컬에 백업됨):", err);
        });
    }
}

// Firebase 모듈이 app.js보다 늦게 로드되는 경우를 대비해 최대 3초 대기
function initFirebaseSync(retries = 20) {
    if (window.signInAnonymously && window.auth && window.onSnapshot && window.dbDocRef) {
        window.signInAnonymously(window.auth)
            .then(() => {
                window.onSnapshot(window.dbDocRef, snapshot => {
                    function loadLocalHistory() {
                        try {
                            const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
                            const parsed = raw ? JSON.parse(raw) : [];
                            if (Array.isArray(parsed)) {
                                attendanceHistoryList = parsed.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
                            }
                        } catch (e) {
                            console.error("로컬 이력 로드 실패:", e);
                        }
                    }
                    
                    function saveLocalHistory() {
                        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(attendanceHistoryList));
                    }
                    
                    if (snapshot.exists()) {
                        state = { ...state, ...snapshot.data() };
                        ensureStateIntegrity();
                        if (currentUser && state.accounts[currentUser.username]) {
                            currentUser.role = state.accounts[currentUser.username].role || "일반";
                        }
                        renderApp();
                    } else {
                        ensureStateIntegrity();
                        saveStateToFirestore();
                        renderApp();
                    }

                    if (window.historyColRef) {
                    window.onSnapshot(window.historyColRef, histSnap => {
                        const list = [];
                        histSnap.forEach(docSnap => {
                            list.push({ id: docSnap.id, ...docSnap.data() });
                        });
                        attendanceHistoryList = list.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
                        saveLocalHistory();
                        renderHistorySection();
                    });
                }
                });
            })
            .catch(err => {
                console.error("Firebase 인증 에러 (로컬 모드로 실행):", err);
                ensureStateIntegrity();
                renderApp();
            });
        return;
    }

    if (retries > 0) {
        setTimeout(() => initFirebaseSync(retries - 1), 150);
    } else {
        console.warn("Firebase SDK 로드 시간 초과: 로컬 모드로 실행합니다.");
        ensureStateIntegrity();
        renderApp();
    }
}

window.addEventListener("DOMContentLoaded", () => {
    loadLocalState();
    loadLocalHistory();
    ensureStateIntegrity();
    buildAttendanceCards();
    populateClanSelect();
    renderApp();
    initFirebaseSync();

    // 출석 탭이 열려 있을 때만 1초마다 남은 시간 갱신 (DB 저장 없음)
    setInterval(() => {
        const attendanceTab = document.getElementById("tab-attendance");
        if (currentUser && attendanceTab && attendanceTab.classList.contains("active")) {
            renderAttendance();
        }
    }, 1000);
});


// ==========================================
// 📌 4. 인증 (로그인 / 회원가입 / 로그아웃)
// ==========================================

function switchAuthTab(tab) {
    document.getElementById("loginForm").classList.toggle("hidden", tab !== "login");
    document.getElementById("signupForm").classList.toggle("hidden", tab !== "signup");

    document.getElementById("loginTabBtn").className = tab === "login"
        ? "flex-1 py-2 font-bold text-cyanAccent border-b-2 border-cyanAccent"
        : "flex-1 py-2 font-bold text-gray-400 border-b-2 border-transparent hover:text-white";

    document.getElementById("signupTabBtn").className = tab === "signup"
        ? "flex-1 py-2 font-bold text-gold border-b-2 border-gold"
        : "flex-1 py-2 font-bold text-gray-400 border-b-2 border-transparent hover:text-white";
}

async function handleSignup() {
    const idInput = document.getElementById("signupId");
    const pwInput = document.getElementById("signupPw");
    const cls = document.getElementById("signupClass").value;
    const clan = document.getElementById("signupClan")?.value || CLAN_OPTIONS[0];

    const id = idInput.value.trim();
    const pw = pwInput.value.trim();

    if (!id || !pw) return alert("아이디와 비밀번호를 입력해주세요.");
    if (id === MAIN_ADMIN_ID) return alert("해당 아이디는 예약된 메인 관리자 계정입니다.");
    if (state.accounts[id]) return alert("이미 존재하는 아이디입니다.");

    const pwHash = await sha256(pw);
    const defaultRole = "일반";

    state.accounts[id] = { passwordHash: pwHash, role: defaultRole, clan, class: cls, cp: 0 };

    if (!state.members.some(m => m.username === id)) {
        state.members.push({ username: id, clan, class: cls, cp: 0, role: defaultRole });
    }

    idInput.value = "";
    pwInput.value = "";

    saveStateToFirestore();
    alert("회원가입이 완료되었습니다!");
    currentUser = { username: id, role: defaultRole };
    renderApp();
}

async function handleLogin() {
    const idInput = document.getElementById("loginId");
    const pwInput = document.getElementById("loginPw");
    const id = idInput.value.trim();
    const pw = pwInput.value.trim();

    if (!id || !pw) return alert("아이디와 비밀번호를 모두 입력해 주세요.");

    const inputHash = await sha256(pw);
    const account = state.accounts[id];

    // 메인 관리자 최초 1회 비밀번호 해시 등록
    if (id === MAIN_ADMIN_ID && account && !account.passwordHash) {
        if (!confirm("메인 관리자 비밀번호가 아직 등록되지 않았습니다.\n지금 입력한 비밀번호로 설정하시겠습니까?")) {
            return;
        }
        account.passwordHash = inputHash;
        savePartialState({ accounts: { [MAIN_ADMIN_ID]: account } });
        pwInput.value = "";
        currentUser = { username: MAIN_ADMIN_ID, role: "메인 관리자" };
        renderApp();
        return;
    }

    if (account && account.passwordHash === inputHash) {
        pwInput.value = "";
        currentUser = { username: id, role: account.role || "일반" };
        renderApp();
        return;
    }

    alert("아이디 또는 비밀번호가 올바르지 않습니다.");
}

function handleLogout() {
    const pwEl = document.getElementById("globalAttendancePw");
    const toggleBtn = document.getElementById("togglePwBtn");
    if (pwEl) {
        pwEl.value = "";
        pwEl.style.webkitTextSecurity = "disc";
    }
    if (toggleBtn) toggleBtn.innerText = "보기";

    currentUser = null;
    renderApp();
}

function switchTab(tabId) {
    document.querySelectorAll(".tab-content").forEach(el => el.classList.remove("active"));
    const targetTab = document.getElementById(`tab-${tabId}`);
    if (targetTab) targetTab.classList.add("active");

    document.querySelectorAll(".nav-btn").forEach(btn => {
        const isTarget = btn.getAttribute("onclick")?.includes(`'${tabId}'`);
        btn.className = isTarget
            ? "nav-btn w-full flex items-center space-x-3 px-3 py-2.5 rounded text-sm font-semibold bg-cyanAccent/10 text-cyanAccent"
            : "nav-btn w-full flex items-center space-x-3 px-3 py-2.5 rounded text-sm font-semibold text-gray-400 hover:bg-gray-800 hover:text-white";
    });

    if (tabId === "attendance") renderAttendance();
    if (tabId === "diamonds") calculateDia();
}


// ==========================================
// 📌 5. 출석 체크 시스템 (누적 점수 + 2주 초기화)
// ==========================================

function getAttendanceCount(val) {
    if (typeof val === "number" && Number.isFinite(val)) return Math.max(0, Math.floor(val));
    return val === true ? 1 : 0;
}

function toggleAttendancePwVisibility() {
    const pwInput = document.getElementById("globalAttendancePw");
    const toggleBtn = document.getElementById("togglePwBtn");
    if (!pwInput || !toggleBtn) return;

    const isHidden = pwInput.style.webkitTextSecurity !== "none";
    pwInput.style.webkitTextSecurity = isHidden ? "none" : "disc";
    toggleBtn.innerText = isHidden ? "숨기기" : "보기";
}

function buildAttendanceCards() {
    const container = document.getElementById("attendanceContainer");
    if (!container) return;

    container.innerHTML = ATTENDANCE_GROUPS.map(group => `
        <div class="bg-cardBg p-5 rounded-lg border border-gray-800 space-y-3">
            <div class="flex items-center space-x-2 ${group.titleClass} font-bold">
                <i data-lucide="${group.icon}" class="w-5 h-5"></i>
                <span>${group.title}</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${group.items.map(item => `
                    <div class="bg-darkBg p-4 rounded border border-gray-800 space-y-2 ${item.fullWidth ? "md:col-span-2" : ""}">
                        <div class="flex justify-between items-center">
                            <span class="text-xs font-bold ${item.labelClass}">${item.label} <span class="text-[10px] text-gray-500">(${item.points}점)</span></span>
                            <div id="control-${item.key}" class="admin-control-box hidden flex items-center space-x-1">
                                <span id="pw-badge-${item.key}" class="hidden text-[10px] text-gray-400 mr-1"></span>
                                <button onclick="toggleSingleOpen('${item.key}', true)" class="text-[10px] ${item.openBtnClass} font-bold px-2.5 py-1 rounded">오픈</button>
                                <button onclick="toggleSingleOpen('${item.key}', false)" class="text-[10px] bg-red-600 text-white font-bold px-2.5 py-1 rounded">잠금</button>
                            </div>
                        </div>
                        <button onclick="toggleAttendance('${item.key}')" id="btn-${item.key}" class="w-full py-3 px-4 rounded text-sm font-bold bg-gray-900/50 text-gray-500 border border-gray-800 cursor-not-allowed flex justify-between items-center">
                            <span>${item.btnText}</span><span id="status-${item.key}" class="text-xs">🔒 잠김</span>
                        </button>
                    </div>
                `).join("")}
            </div>
        </div>
    `).join("");
}

function populateClanSelect() {
    const signupClanEl = document.getElementById("signupClan");
    if (!signupClanEl) return;
    signupClanEl.innerHTML = CLAN_OPTIONS.map(
        clan => `<option value="${escapeHtml(clan)}">${escapeHtml(clan)}</option>`
    ).join("");
}

function getTodayDateKey() {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function toggleSingleOpen(key, isOpen) {
    if (!isManager()) {
        return alert("1~3순위 권한(메인 관리자, 마스터, 부마스터)만 출석을 관리할 수 있습니다.");
    }

    const label = ATTENDANCE_MAP[key]?.label || key;
    const prevConfig = state.attendanceConfigs[key] || {};
    const now = Date.now();
    const todayStr = getTodayDateKey();

    if (isOpen) {
        // 1) 현재 이미 열려 있는 상태면 중복 오픈 차단
        if (prevConfig.isOpen && prevConfig.expireAt && now <= prevConfig.expireAt) {
            return alert(`[${label}] 항목은 이미 오픈되어 진행 중입니다.`);
        }

        // 2) 오늘 이미 열었던 이력이 있으면 운영진에게 재확인
        if (prevConfig.openedDate === todayStr) {
            const proceed = confirm(
                `⚠️ [${label}] 항목은 오늘(${todayStr}) 이미 오픈한 이력이 있습니다.\n` +
                `실수로 중복 오픈하는 경우 [취소]를 눌러주세요.\n\n` +
                `(미출석 인원 추가 출석을 위해 다시 열려면 [확인]을 누르세요. 오늘 이미 출석한 인원은 중복 집계되지 않습니다.)`
            );
            if (!proceed) return;
        }

        const pwEl = document.getElementById("globalAttendancePw");
        const pwInput = pwEl ? pwEl.value.trim() : "";

        if (currentUser.username !== MAIN_ADMIN_ID && !pwInput) {
            if (pwEl) pwEl.focus();
            return alert("상단 비밀번호 입력창에 출석 비밀번호를 먼저 입력해 주세요.");
        }

        state.attendanceConfigs[key] = {
            isOpen: true,
            password: pwInput,
            sessionId: todayStr,
            openedDate: todayStr,
            expireAt: now + ATTENDANCE_DURATION_MS
        };
        const pwNotice = pwInput ? `비밀번호: ${pwInput}` : "비밀번호 없음";
        alert(`[${label}] 항목이 오픈되었습니다! (${pwNotice} · 10분간 출석 가능)`);
    } else {
        state.attendanceConfigs[key] = {
            isOpen: false,
            password: "",
            sessionId: null,
            openedDate: prevConfig.openedDate || null,
            expireAt: null
        };
        alert(`[${label}] 항목이 마감(잠금)되었습니다.`);
    }

    savePartialState({ attendanceConfigs: { [key]: state.attendanceConfigs[key] } });
    renderAttendance();
}

function toggleAttendance(key) {
    if (!currentUser) return;

    const config = state.attendanceConfigs[key] || { isOpen: false };
    if (!config.isOpen) {
        return alert("이 출석 항목은 아직 관리자에 의해 오픈되지 않았습니다!");
    }

    if (config.expireAt && Date.now() > config.expireAt) {
        renderAttendance();
        return alert("출석 가능 시간(10분)이 지나 마감되었습니다!");
    }

    const username = currentUser.username;
    if (!state.attendance[username] || Array.isArray(state.attendance[username])) {
        state.attendance[username] = {};
    }
    if (!state.attendanceSessions[username] || typeof state.attendanceSessions[username] !== "object") {
        state.attendanceSessions[username] = {};
    }

    const todayStr = getTodayDateKey();
    const isCheckedToday = state.attendanceSessions[username][key] === todayStr;
    const prevCount = getAttendanceCount(state.attendance[username][key]);

    let nextCount;
    let nextSessionDate;

    if (isCheckedToday) {
        if (!confirm("오늘 이미 출석 완료된 항목입니다. 출석을 취소하시겠습니까?")) return;
        nextCount = Math.max(0, prevCount - 1);
        nextSessionDate = null;
    } else {
        if (config.password) {
            const pwEl = document.getElementById("globalAttendancePw");
            const inputPw = pwEl ? pwEl.value.trim() : "";

            if (!inputPw) {
                if (pwEl) pwEl.focus();
                return alert("상단 비밀번호 입력창에 출석 비밀번호를 먼저 입력해 주세요.");
            }
            if (inputPw !== config.password) {
                if (pwEl) pwEl.focus();
                return alert("출석 비밀번호가 일치하지 않습니다!");
            }
        }
        nextCount = prevCount + 1;
        nextSessionDate = todayStr;
    }

    state.attendance[username][key] = nextCount;
    state.attendanceSessions[username][key] = nextSessionDate;

    savePartialState({
        attendance: { [username]: { [key]: nextCount } },
        attendanceSessions: { [username]: { [key]: nextSessionDate } }
    });
    renderAttendance();
}

function renderAttendance() {
    if (!currentUser) return;

    const canManage = isManager();
    document.querySelectorAll(".admin-control-box").forEach(el => {
        el.classList.toggle("hidden", !canManage);
    });

    const guideEl = document.getElementById("attendancePwGuide");
    if (guideEl) {
        guideEl.innerText = canManage
            ? "여기에 비밀번호를 입력한 뒤 아래 항목의 [오픈]을 누르면 해당 비밀번호로 10분간 열립니다."
            : "관리자가 안내한 비밀번호를 입력한 뒤 아래 오픈된 항목의 [출석하기]를 누르세요.";
    }

    const userAttendance = state.attendance[currentUser.username] || {};
    const userSessions = state.attendanceSessions[currentUser.username] || {};
    const now = Date.now();
    const todayStr = getTodayDateKey();

    ATTENDANCE_ITEMS.forEach(({ key }) => {
        const btn = document.getElementById(`btn-${key}`);
        const status = document.getElementById(`status-${key}`);
        const pwBadge = document.getElementById(`pw-badge-${key}`);
        if (!btn || !status) return;

        const config = state.attendanceConfigs[key] || { isOpen: false };
        const isExpired = !!(config.expireAt && now > config.expireAt);
        const isActive = !!(config.isOpen && !isExpired);
        const count = getAttendanceCount(userAttendance[key]);
        const isCheckedToday = userSessions[key] === todayStr;

        if (pwBadge) {
            if (canManage && isActive && config.password) {
                pwBadge.innerText = `🔑 ${config.password}`;
                pwBadge.classList.remove("hidden");
            } else {
                pwBadge.innerText = "";
                pwBadge.classList.add("hidden");
            }
        }

        if (!isActive) {
            btn.className = "w-full py-3 px-4 rounded text-sm font-bold bg-gray-900/50 text-gray-500 border border-gray-800 cursor-not-allowed flex justify-between items-center";
            status.innerText = isCheckedToday
                ? `오늘 완료 ✔️ (누적 ${count}회 · 🔒 잠김)`
                : (count > 0 ? `누적 ${count}회 · 🔒 잠김` : "🔒 잠김");
            return;
        }

        const remainingSec = Math.max(0, Math.floor((config.expireAt - now) / 1000));
        const min = Math.floor(remainingSec / 60);
        const sec = String(remainingSec % 60).padStart(2, "0");
        const timerStr = `⏱️ ${min}분 ${sec}초 남음`;

        if (isCheckedToday) {
            btn.className = "w-full py-3 px-4 rounded text-sm font-bold bg-blue-600 text-white shadow transition flex justify-between items-center cursor-pointer";
            status.innerText = `완료됨 ✔️ (누적 ${count}회 · ${timerStr})`;
        } else {
            btn.className = "w-full py-3 px-4 rounded text-sm font-bold bg-gray-800 text-gray-300 hover:bg-gray-700 transition flex justify-between items-center cursor-pointer";
            status.innerText = count > 0 ? `누적 ${count}회 · ${timerStr}` : timerStr;
        }
    });

    renderAttendanceScoreboard();
}

function formatShortDate(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

function renderAttendanceScoreboard() {
    const tbody = document.getElementById("attendanceScoreboardBody");
    const cycleInfoEl = document.getElementById("attendanceCycleInfo");
    const resetBtn = document.getElementById("resetAttendanceBtn");
    if (!tbody) return;

    const canManage = isManager();
    if (resetBtn) {
        resetBtn.classList.toggle("hidden", !canManage);
    }

    if (cycleInfoEl) {
        if (state.lastAttendanceResetAt) {
            const nextResetTs = state.lastAttendanceResetAt + 14 * 24 * 60 * 60 * 1000;
            const elapsedDays = Math.floor((Date.now() - state.lastAttendanceResetAt) / (1000 * 60 * 60 * 24));
            const dateStr = formatShortDate(state.lastAttendanceResetAt);
            const nextStr = formatShortDate(nextResetTs);

            cycleInfoEl.innerHTML = elapsedDays >= 14
                ? `최근 초기화: ${dateStr} (<span class="text-red-400 font-bold">경과 ${elapsedDays}일 · 2주 초기화 시기가 지났습니다</span>)`
                : `최근 초기화: ${dateStr} (D+${elapsedDays}일 · 다음 2주 예정일: <span class="text-cyanAccent">${nextStr}</span>)`;
        } else {
            cycleInfoEl.innerText = "2주(14일) 단위로 출석 점수를 집계합니다. (초기화 이력 없음)";
        }
    }

    const rows = getVisibleMembers().map(member => {
        const stats = getMemberAttendanceStats(member.username);
        return {
            username: member.username,
            role: member.role,
            cp: member.cp || 0,
            totalCount: stats.totalCount,
            totalScore: stats.totalScore,
            summaryText: stats.summaryText
        };
    });

    rows.sort((a, b) => (b.totalScore - a.totalScore) || (b.totalCount - a.totalCount) || (b.cp - a.cp));

    if (!rows.length) {
        const colSpan = canManage ? 6 : 5;
        tbody.innerHTML = `<tr><td colspan="${colSpan}" class="p-4 text-center text-gray-500">등록된 클랜원이 없습니다.</td></tr>`;
        renderHistorySection();
        return;
    }

    tbody.innerHTML = rows.map((row, idx) => {
        const rank = idx + 1;
        const isMe = currentUser && row.username === currentUser.username;
        const safeName = escapeHtml(row.username);
        let rankBadge = `<span class="text-gray-400 font-mono">${rank}위</span>`;
        if (rank === 1 && row.totalScore > 0) rankBadge = `<span class="text-gold font-black">🥇 1위</span>`;
        else if (rank === 2 && row.totalScore > 0) rankBadge = `<span class="text-gray-200 font-bold">🥈 2위</span>`;
        else if (rank === 3 && row.totalScore > 0) rankBadge = `<span class="text-amber-600 font-bold">🥉 3위</span>`;

        return `
            <tr class="${isMe ? "bg-cyanAccent/10" : "hover:bg-gray-800/50"}">
                <td class="p-3 whitespace-nowrap">${rankBadge}</td>
                <td class="p-3 font-bold text-white whitespace-nowrap">
                    ${safeName}
                    ${isMe ? `<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-cyanAccent/20 text-cyanAccent border border-cyanAccent/40">나</span>` : ""}
                </td>
                <td class="p-3 text-xs text-gray-400">${row.summaryText}</td>
                <td class="p-3 text-right font-mono text-gray-200 whitespace-nowrap">${row.totalCount}회</td>
                <td class="p-3 text-right font-mono font-bold text-cyanAccent whitespace-nowrap">${row.totalScore.toLocaleString()}점</td>
                ${canManage ? `
                    <td class="p-3 text-right whitespace-nowrap">
                        <button type="button" data-username="${safeName}" onclick="openAttendanceEditModal(this.dataset.username)"
                            class="px-2.5 py-1 rounded text-xs font-semibold bg-gray-800 hover:bg-cyanAccent/20 text-cyanAccent border border-gray-700 hover:border-cyanAccent/50 transition">
                            횟수 수정
                        </button>
                    </td>
                ` : ""}
            </tr>
        `;
    }).join("");

    renderHistorySection();
}

// --- 관리자 전용 출석 횟수 수정 모달 ---

function openAttendanceEditModal(username) {
    if (!isManager()) return alert("관리자 권한이 없습니다.");

    const modal = document.getElementById("attendanceEditModal");
    const fieldsEl = document.getElementById("attendanceEditFields");
    const targetNameEl = document.getElementById("editAttTargetName");
    if (!modal || !fieldsEl || !targetNameEl) return;

    editingAttendanceUser = username;
    targetNameEl.innerText = username;

    const userAtt = state.attendance[username] || {};

    fieldsEl.innerHTML = ATTENDANCE_GROUPS.map(group => `
        <div class="bg-darkBg p-3.5 rounded-lg border border-gray-800 space-y-2.5">
            <div class="text-xs font-bold ${group.titleClass}">${group.title}</div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                ${group.items.map(item => {
                    const count = getAttendanceCount(userAtt[item.key]);
                    return `
                        <div class="flex items-center justify-between bg-cardBg px-3 py-2 rounded border border-gray-800">
                            <span class="text-xs text-gray-200">${item.label} <span class="text-[10px] text-gray-500">(${item.points}점)</span></span>
                            <div class="flex items-center space-x-1">
                                <button type="button" onclick="stepEditAttendance('${item.key}', -1)"
                                    class="w-6 h-6 rounded bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold text-xs">-</button>
                                <input type="number" min="0" id="edit-att-${item.key}" value="${count}" oninput="updateEditAttendancePreview()"
                                    class="w-12 text-center border border-gray-700 rounded py-0.5 text-xs font-mono outline-none focus:border-cyanAccent">
                                <button type="button" onclick="stepEditAttendance('${item.key}', 1)"
                                    class="w-6 h-6 rounded bg-gray-800 hover:bg-gray-700 text-cyanAccent font-bold text-xs">+</button>
                            </div>
                        </div>
                    `;
                }).join("")}
            </div>
        </div>
    `).join("");

    updateEditAttendancePreview();
    modal.classList.remove("hidden");
    if (window.lucide) lucide.createIcons();
}

function stepEditAttendance(key, delta) {
    const input = document.getElementById(`edit-att-${key}`);
    if (!input) return;
    const next = Math.max(0, (parseInt(input.value, 10) || 0) + delta);
    input.value = next;
    updateEditAttendancePreview();
}

function updateEditAttendancePreview() {
    const previewEl = document.getElementById("editAttPreviewScore");
    if (!previewEl) return;

    let totalCount = 0;
    let totalScore = 0;
    ATTENDANCE_ITEMS.forEach(item => {
        const val = Math.max(0, parseInt(document.getElementById(`edit-att-${item.key}`)?.value, 10) || 0);
        totalCount += val;
        totalScore += val * (item.points || 1);
    });

    previewEl.innerText = `변경 후 예상: 총 ${totalCount}회 · ${totalScore.toLocaleString()}점`;
}

function closeAttendanceEditModal() {
    editingAttendanceUser = null;
    const modal = document.getElementById("attendanceEditModal");
    if (modal) modal.classList.add("hidden");
}

function saveMemberAttendanceEdit() {
    if (!isManager() || !editingAttendanceUser) return;

    const username = editingAttendanceUser;
    const updatedAtt = {};
    const updatedSessions = { ...(state.attendanceSessions[username] || {}) };
    const todayStr = getTodayDateKey();

    ATTENDANCE_ITEMS.forEach(item => {
        const val = Math.max(0, parseInt(document.getElementById(`edit-att-${item.key}`)?.value, 10) || 0);
        updatedAtt[item.key] = val;
        if (val === 0 && updatedSessions[item.key] === todayStr) {
            updatedSessions[item.key] = null;
        }
    });

    state.attendance[username] = updatedAtt;
    state.attendanceSessions[username] = updatedSessions;

    savePartialState({
        attendance: { [username]: updatedAtt },
        attendanceSessions: { [username]: updatedSessions }
    });

    closeAttendanceEditModal();
    renderApp();
    alert(`${username} 님의 출석 횟수가 수정되었습니다.`);
}

// --- 2주 이력 저장 및 초기화 ---

async function resetAllAttendance() {
    if (!isManager()) {
        return alert("1~3순위 권한(메인 관리자, 마스터, 부마스터)만 출석을 초기화할 수 있습니다.");
    }

    const now = Date.now();
    const startStr = state.lastAttendanceResetAt ? formatShortDate(state.lastAttendanceResetAt) : "최초 집계";
    const endStr = formatShortDate(now);
    const periodLabel = `${startStr} ~ ${endStr}`;

    if (!confirm(
        `⚠️ [2주 출석 이력 저장 및 초기화]\n` +
        `집계 기간: ${periodLabel}\n\n` +
        `현재 모든 클랜원의 출석 기록을 DB 이력에 저장한 뒤, 누적 횟수와 점수를 0으로 초기화합니다.\n계속하시겠습니까?`
    )) {
        return;
    }

    const records = getVisibleMembers().map(member => {
        const stats = getMemberAttendanceStats(member.username);
        const userAtt = state.attendance[member.username] || {};
        const items = {};
        ATTENDANCE_ITEMS.forEach(item => {
            items[item.key] = getAttendanceCount(userAtt[item.key]);
        });

        return {
            username: member.username,
            clan: member.clan || "미지정",
            class: member.class || "",
            totalCount: stats.totalCount,
            totalScore: stats.totalScore,
            summaryText: stats.summaryText,
            items
        };
    }).sort((a, b) => (b.totalScore - a.totalScore) || (b.totalCount - a.totalCount));

    const archiveId = `cycle_${now}`;
    const archiveDoc = {
        id: archiveId,
        periodLabel,
        startAt: state.lastAttendanceResetAt || null,
        savedAt: now,
        savedBy: currentUser.username,
        records
    };

    // 1) Firestore 별도 컬렉션에 이력 저장 (오프라인 시 로컬 백업)
    if (window.setDoc && window.doc && window.historyColRef) {
        try {
            await window.setDoc(window.doc(window.historyColRef, archiveId), archiveDoc);
        } catch (err) {
            console.error("Firestore 이력 저장 실패 (로컬에 백업됨):", err);
        }
    }

    attendanceHistoryList = [archiveDoc, ...attendanceHistoryList.filter(h => h.id !== archiveId)];
    saveLocalHistory();

    // 2) 현재 주기 출석 데이터 초기화
    state.attendance = {};
    state.attendanceSessions = {};
    state.lastAttendanceResetAt = now;
    Object.values(state.attendanceConfigs).forEach(cfg => {
        if (cfg) cfg.openedDate = null;
    });

    saveStateToFirestore();
    renderApp();
    alert(`[${periodLabel}] 출석 이력이 저장되었으며, 현재 점수가 초기화되었습니다.`);
}

function renderHistorySection() {
    const selectEl = document.getElementById("attendanceHistorySelect");
    const deleteBtn = document.getElementById("deleteHistoryBtn");
    if (!selectEl) return;

    const canDeleteHistory = currentUser && ["메인 관리자", "마스터"].includes(currentUser.role);
    if (deleteBtn) {
        deleteBtn.classList.toggle("hidden", !canDeleteHistory || attendanceHistoryList.length === 0);
    }

    if (!attendanceHistoryList.length) {
        selectEl.innerHTML = `<option value="">저장된 이력 없음</option>`;
        renderSelectedHistory();
        return;
    }

    const prevSelected = selectEl.value;
    selectEl.innerHTML = attendanceHistoryList.map(h => {
        const activeCount = (h.records || []).filter(r => r.totalCount > 0).length;
        return `<option value="${escapeHtml(h.id)}">${escapeHtml(h.periodLabel)} (참여 ${activeCount}명 · 저장: ${escapeHtml(h.savedBy || "-")})</option>`;
    }).join("");

    if (prevSelected && attendanceHistoryList.some(h => h.id === prevSelected)) {
        selectEl.value = prevSelected;
    }

    renderSelectedHistory();
}

function renderSelectedHistory() {
    const selectEl = document.getElementById("attendanceHistorySelect");
    const viewerEl = document.getElementById("attendanceHistoryViewer");
    if (!selectEl || !viewerEl) return;

    const selectedId = selectEl.value;
    const archive = attendanceHistoryList.find(h => h.id === selectedId);

    if (!archive) {
        viewerEl.innerHTML = `<p class="text-xs text-gray-500">아직 저장된 이전 2주 이력이 없습니다. [이력 저장 후 2주 초기화] 실행 시 이곳에 기록됩니다.</p>`;
        return;
    }

    const records = archive.records || [];
    const savedDate = new Date(archive.savedAt);
    const savedTimeStr = `${formatShortDate(archive.savedAt)} ${String(savedDate.getHours()).padStart(2, "0")}:${String(savedDate.getMinutes()).padStart(2, "0")}`;

    viewerEl.innerHTML = `
        <div class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400 bg-darkBg px-3 py-2 rounded border border-gray-800">
                <span>📅 집계 기간: <strong class="text-white">${escapeHtml(archive.periodLabel)}</strong></span>
                <span>저장 일시: ${savedTimeStr} (처리자: ${escapeHtml(archive.savedBy || "-")})</span>
            </div>
            <div class="overflow-x-auto">
                <table class="w-full text-left text-sm text-gray-300">
                    <thead class="bg-gray-900 text-gray-400 uppercase text-xs">
                        <tr>
                            <th class="p-2.5 w-14">순위</th>
                            <th class="p-2.5">닉네임</th>
                            <th class="p-2.5">클랜</th>
                            <th class="p-2.5">항목별 참여 내역</th>
                            <th class="p-2.5 text-right">총 출석</th>
                            <th class="p-2.5 text-right">확정 점수</th>
                        </tr>
                    </thead>
                    <tbody class="divide-y divide-gray-800">
                        ${records.length === 0 ? `
                            <tr><td colspan="6" class="p-3 text-center text-gray-500">기록된 인원이 없습니다.</td></tr>
                        ` : records.map((r, idx) => `
                            <tr class="hover:bg-gray-800/40">
                                <td class="p-2.5 font-mono text-gray-400">${idx + 1}위</td>
                                <td class="p-2.5 font-bold text-white">${escapeHtml(r.username)}</td>
                                <td class="p-2.5 text-xs text-gray-300">${escapeHtml(r.clan || "-")}</td>
                                <td class="p-2.5 text-xs text-gray-400">${escapeHtml(r.summaryText || "")}</td>
                                <td class="p-2.5 text-right font-mono">${(r.totalCount || 0)}회</td>
                                <td class="p-2.5 text-right font-mono font-bold text-cyanAccent">${(r.totalScore || 0).toLocaleString()}점</td>
                            </tr>
                        `).join("")}
                    </tbody>
                </table>
            </div>
        </div>
    `;
}

async function deleteSelectedHistory() {
    if (!currentUser || !["메인 관리자", "마스터"].includes(currentUser.role)) {
        return alert("메인 관리자 또는 마스터만 이력을 삭제할 수 있습니다.");
    }

    const selectEl = document.getElementById("attendanceHistorySelect");
    const selectedId = selectEl?.value;
    const archive = attendanceHistoryList.find(h => h.id === selectedId);
    if (!archive) return;

    if (!confirm(`[${archive.periodLabel}] 저장된 출석 이력을 영구 삭제하시겠습니까?`)) return;

    if (window.deleteDoc && window.doc && window.historyColRef) {
        try {
            await window.deleteDoc(window.doc(window.historyColRef, selectedId));
        } catch (err) {
            console.error("Firestore 이력 삭제 실패:", err);
        }
    }

    attendanceHistoryList = attendanceHistoryList.filter(h => h.id !== selectedId);
    saveLocalHistory();
    renderHistorySection();
}
// ==========================================
// 📌 6. 클랜원 관리 및 공지사항
// ==========================================

function changeMemberRole(username, newRole) {
    if (!isManager()) return alert("관리자 권한이 없습니다.");
    if (username === MAIN_ADMIN_ID && newRole !== "메인 관리자") {
        return alert(`메인 관리자(${MAIN_ADMIN_ID})의 등급은 변경할 수 없습니다.`);
    }

    if (newRole === "마스터") {
        const existingMaster = state.members.find(m => m.role === "마스터" && m.username !== username);
        if (existingMaster) {
            renderApp();
            return alert(`이미 마스터가 존재합니다 (${existingMaster.username}님). 마스터는 단 1명만 지정할 수 있습니다.`);
        }
    }

    if (newRole === "부마스터") {
        const subMasters = state.members.filter(m => m.role === "부마스터" && m.username !== username);
        if (subMasters.length >= 5) {
            renderApp();
            return alert("부마스터는 최대 4명까지만 지정할 수 있습니다.");
        }
    }

    const targetMember = state.members.find(m => m.username === username);
    if (targetMember) targetMember.role = newRole;
    if (state.accounts[username]) state.accounts[username].role = newRole;

    saveStateToFirestore();
    renderApp();
    alert(`${username} 님의 등급이 [${newRole}](으)로 변경되었습니다.`);
}

function changeMemberClan(username, newClan) {
    if (!isManager()) return alert("관리자 권한이 없습니다.");
    if (!CLAN_OPTIONS.includes(newClan)) return;

    const targetMember = state.members.find(m => m.username === username);
    if (targetMember) targetMember.clan = newClan;
    if (state.accounts[username]) state.accounts[username].clan = newClan;

    saveStateToFirestore();
    renderApp();
    alert(`${username} 님의 소속 클랜이 [${newClan}](으)로 변경되었습니다.`);
}

function changeMemberClass(username, newClass) {
    if (!isManager()) return alert("관리자 권한이 없습니다.");
    if (!CLASS_OPTIONS.includes(newClass)) return;

    const targetMember = state.members.find(m => m.username === username);
    if (targetMember) targetMember.class = newClass;
    if (state.accounts[username]) state.accounts[username].class = newClass;

    saveStateToFirestore();
    renderApp();
    alert(`${username} 님의 클래스가 [${newClass}](으)로 변경되었습니다.`);
}

function updateMemberCp(username, newCp) {
    if (!isManager()) return alert("관리자 권한이 없습니다.");

    const parsedCp = Math.max(0, parseInt(newCp, 10) || 0);
    const targetMember = state.members.find(m => m.username === username);

    if (targetMember) {
        targetMember.cp = parsedCp;
        if (state.accounts[username]) state.accounts[username].cp = parsedCp;
        saveStateToFirestore();
        renderApp();
    }
}

function deleteMember(username) {
    if (!currentUser || currentUser.role !== "메인 관리자") {
        return alert("메인 관리자만 클랜원을 삭제할 수 있습니다.");
    }
    if (username === MAIN_ADMIN_ID) return alert("메인 관리자 계정은 삭제할 수 없습니다.");
    if (!confirm(`${username} 님을 명단에서 삭제하시겠습니까?`)) return;

    state.members = state.members.filter(m => m.username !== username);
    delete state.accounts[username];
    delete state.attendance[username];

    saveStateToFirestore();
    renderApp();
}

// 비밀번호 초기화 작
async function resetMemberPassword(username) {
    if (!isManager()) return alert("관리자 권한이 없습니다.");
    if (username === MAIN_ADMIN_ID) return alert("메인 관리자 비밀번호는 여기서 초기화할 수 없습니다.");

    const targetMember = state.members.find(m => m.username === username);
    const targetRole = targetMember?.role || state.accounts[username]?.role || "일반";

    // 본인보다 높거나 같은 등급의 운영진 비밀번호는 초기화 불가 (메인 관리자 제외)
    const roleRank = { "메인 관리자": 4, "마스터": 3, "부마스터": 2, "정예": 1, "일반": 0 };
    if (currentUser.role !== "메인 관리자" && (roleRank[targetRole] ?? 0) >= (roleRank[currentUser.role] ?? 0)) {
        return alert("본인과 같거나 높은 등급의 운영진 비밀번호는 초기화할 수 없습니다.");
    }

    const tempPw = prompt(`${username} 님의 새 임시 비밀번호를 입력하세요:\n(기본값: 1234)`, "1234");
    if (tempPw === null) return;

    const trimmedPw = tempPw.trim();
    if (!trimmedPw) return alert("비밀번호는 공백일 수 없습니다.");

    const newHash = await sha256(trimmedPw);

    // 계정 데이터가 없는 초기 명단 클랜원도 함께 생성·동기화
    state.accounts[username] = {
        role: targetRole,
        class: targetMember?.class || "블러드스테인",
        cp: targetMember?.cp || 0,
        ...state.accounts[username],
        passwordHash: newHash
    };

    savePartialState({ accounts: { [username]: state.accounts[username] } });
    alert(`${username} 님의 비밀번호가 [${trimmedPw}](으)로 초기화되었습니다.`);
}

function addNotice() {
    if (!isManager()) return alert("관리자 권한이 없습니다.");

    const titleEl = document.getElementById("noticeTitleInput");
    const contentEl = document.getElementById("noticeContentInput");
    const title = titleEl.value.trim();
    const content = contentEl.value.trim();

    if (!title) return alert("공지 제목을 입력해 주세요.");

    state.notices.unshift({ id: Date.now(), title, content });
    titleEl.value = "";
    contentEl.value = "";

    saveStateToFirestore();
    renderApp();
}

function deleteNotice(id) {
    if (!currentUser || !["메인 관리자", "마스터"].includes(currentUser.role)) {
        return alert("메인 관리자 또는 마스터만 공지를 삭제할 수 있습니다.");
    }
    if (!confirm("이 공지를 삭제하시겠습니까?")) return;

    state.notices = state.notices.filter(n => n.id !== id);
    saveStateToFirestore();
    renderApp();
}

function getMemberAttendanceStats(username) {
    const userAtt = state.attendance[username] || {};
    let totalCount = 0;
    let totalScore = 0;

    const groupSummaries = ATTENDANCE_GROUPS.map(group => {
        let groupCount = 0;
        group.items.forEach(item => {
            const c = getAttendanceCount(userAtt[item.key]);
            groupCount += c;
            totalCount += c;
            totalScore += c * (item.points || 1);
        });
        return `${group.title.replace(" 보스", "")} ${groupCount}회`;
    });

    return {
        totalCount,
        totalScore,
        summaryText: groupSummaries.join(" · ")
    };
}
// ==========================================
// 📌 7. 다이아 분배 계산기 (운영비 10% · 도둑단 80% · 바이트 10% / 출석점수 비례)
// ==========================================

let lastDiaCopyText = "";

function buildClanDiaSection(clanName, poolAmount, visibleMembers, badgeClass) {
    const members = visibleMembers
        .filter(m => (m.clan || "") === clanName)
        .map(m => {
            const stats = getMemberAttendanceStats(m.username);
            return {
                username: m.username,
                cp: m.cp || 0,
                count: stats.totalCount,
                score: stats.totalScore
            };
        })
        .sort((a, b) => (b.score - a.score) || (b.count - a.count) || (b.cp - a.cp));

    const clanTotalScore = members.reduce((sum, m) => sum + m.score, 0);

    const rows = members.map(m => {
        const ratio = clanTotalScore > 0 ? (m.score / clanTotalScore) : 0;
        const diamonds = clanTotalScore > 0 ? Math.floor(poolAmount * ratio) : 0;
        return {
            ...m,
            ratioPercent: (ratio * 100).toFixed(1),
            diamonds
        };
    });

    const distributedSum = rows.reduce((sum, r) => sum + r.diamonds, 0);
    const poolRemainder = poolAmount - distributedSum;

    const html = `
        <div class="bg-darkBg p-4 rounded-lg border border-gray-800 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div class="flex items-center space-x-2">
                    <span class="${badgeClass} px-2.5 py-0.5 rounded border text-xs font-bold">${escapeHtml(clanName)}</span>
                    <span class="text-sm font-bold text-white">배정 총액: <span class="text-cyanAccent">${poolAmount.toLocaleString()} 💎</span></span>
                </div>
                <div class="text-xs text-gray-400">
                    인원 ${rows.length}명 · 클랜 총점 <span class="text-white font-semibold">${clanTotalScore.toLocaleString()}점</span>
                    ${poolRemainder > 0 ? ` · <span class="text-amber-400">버림 자투리 ${poolRemainder.toLocaleString()} 💎</span>` : ""}
                </div>
            </div>

            ${rows.length === 0 ? `
                <p class="text-xs text-gray-500 py-2">소속된 클랜원이 없습니다.</p>
            ` : clanTotalScore === 0 ? `
                <p class="text-xs text-amber-400 py-2">⚠️ 현재 ${escapeHtml(clanName)} 소속 클랜원의 누적 출석 점수가 모두 0점이어서 분배할 수 없습니다.</p>
            ` : `
                <div class="overflow-x-auto">
                    <table class="w-full text-left text-sm text-gray-300">
                        <thead class="bg-gray-900 text-gray-400 uppercase text-xs">
                            <tr>
                                <th class="p-2">닉네임</th>
                                <th class="p-2 text-right">출석 점수</th>
                                <th class="p-2 text-right">지분율</th>
                                <th class="p-2 text-right">분배 다이아</th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-gray-800">
                            ${rows.map(r => `
                                <tr class="${r.diamonds === 0 ? "text-gray-500" : "hover:bg-gray-800/40"}">
                                    <td class="p-2 font-semibold ${r.diamonds > 0 ? "text-white" : ""}">${escapeHtml(r.username)}</td>
                                    <td class="p-2 text-right font-mono">${r.score.toLocaleString()}점 <span class="text-[11px] text-gray-500">(${r.count}회)</span></td>
                                    <td class="p-2 text-right font-mono text-gray-400">${r.ratioPercent}%</td>
                                    <td class="p-2 text-right font-mono font-bold ${r.diamonds > 0 ? "text-cyanAccent" : "text-gray-500"}">${r.diamonds.toLocaleString()} 💎</td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            `}
        </div>
    `;

    const textLines = [
        `[${clanName} - 배정 ${poolAmount.toLocaleString()} 다이아 / 총 ${clanTotalScore}점]`,
        ...(clanTotalScore === 0
            ? ["(출석 점수 없음)"]
            : rows.filter(r => r.diamonds > 0).map(r => `- ${r.username} (${r.score}점, ${r.ratioPercent}%): ${r.diamonds.toLocaleString()} 다이아`)),
        ...(poolRemainder > 0 ? [`* 소수점 버림 잔여: ${poolRemainder.toLocaleString()} 다이아`] : [])
    ];

    return { html, textLines, poolRemainder };
}

function calculateDia() {
    const input = document.getElementById("totalDiaInput");
    const resultEl = document.getElementById("diaResultTable");
    if (!input || !resultEl) return;

    const totalDia = Math.max(0, parseInt(input.value, 10) || 0);
    const visibleMembers = getVisibleMembers();

    if (!visibleMembers.length || totalDia <= 0) {
        lastDiaCopyText = "";
        resultEl.innerHTML = `<p class="text-xs text-gray-500 mt-2">분배할 총 다이아 수량을 입력하면 운영비(10%)와 클랜별 출석점수 차등 수량이 계산됩니다.</p>`;
        return;
    }

    const adminFee = Math.floor(totalDia * 0.10);
    const dodukPool = Math.floor(totalDia * 0.80);
    const bytePool = Math.floor(totalDia * 0.10);
    const splitRemainder = totalDia - (adminFee + dodukPool + bytePool);

    const unassignedMembers = visibleMembers.filter(m => !CLAN_OPTIONS.includes(m.clan || ""));

    const dodukSection = buildClanDiaSection(
        "도둑단",
        dodukPool,
        visibleMembers,
        "bg-cyanAccent/15 text-cyanAccent border-cyanAccent/40"
    );
    const byteSection = buildClanDiaSection(
        "바이트",
        bytePool,
        visibleMembers,
        "bg-amber-500/15 text-gold border-amber-500/40"
    );

    const totalRemainder = splitRemainder + dodukSection.poolRemainder + byteSection.poolRemainder;

    lastDiaCopyText = [
        `💎 DOKDO 다이아 정산 내역 (총 ${totalDia.toLocaleString()} 다이아)`,
        `• 클랜 운영비 (10%): ${adminFee.toLocaleString()} 다이아`,
        `• 도둑단 배정 (80%): ${dodukPool.toLocaleString()} 다이아`,
        `• 바이트 배정 (10%): ${bytePool.toLocaleString()} 다이아`,
        ...(totalRemainder > 0 ? [`• 버림 잔여 합계 (운영비 귀속): ${totalRemainder.toLocaleString()} 다이아`] : []),
        "",
        ...dodukSection.textLines,
        "",
        ...byteSection.textLines
    ].join("\n");

    resultEl.innerHTML = `
        <div class="space-y-4 mt-4">
            <!-- 상단 배분 요약 카드 -->
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div class="bg-darkBg p-3.5 rounded-lg border border-gray-800">
                    <div class="text-xs text-gray-400">클랜 운영비 (10%)</div>
                    <div class="text-xl font-black text-gold mt-1">${adminFee.toLocaleString()} 💎</div>
                    ${totalRemainder > 0 ? `<div class="text-[11px] text-gray-400 mt-0.5">+ 버림 자투리 ${totalRemainder.toLocaleString()} 💎</div>` : ""}
                </div>
                <div class="bg-darkBg p-3.5 rounded-lg border border-cyanAccent/30">
                    <div class="text-xs text-gray-400">도둑단 배정 풀 (80%)</div>
                    <div class="text-xl font-black text-cyanAccent mt-1">${dodukPool.toLocaleString()} 💎</div>
                </div>
                <div class="bg-darkBg p-3.5 rounded-lg border border-amber-500/30">
                    <div class="text-xs text-gray-400">바이트 배정 풀 (10%)</div>
                    <div class="text-xl font-black text-amber-300 mt-1">${bytePool.toLocaleString()} 💎</div>
                </div>
            </div>

            ${unassignedMembers.length > 0 ? `
                <div class="bg-amber-950/40 border border-amber-600/50 rounded-lg p-3 text-xs text-amber-300">
                    ⚠️ 소속 클랜이 <strong>미지정</strong>인 인원(${unassignedMembers.map(m => escapeHtml(m.username)).join(", ")})은 분배에서 제외되었습니다. 클랜원 명단에서 소속 클랜을 지정해 주세요.
                </div>
            ` : ""}

            <div class="flex justify-end">
                <button type="button" onclick="copyDiaResult()"
                    class="px-3 py-1.5 rounded text-xs font-bold bg-gray-800 hover:bg-gray-700 text-cyanAccent border border-gray-700 transition">
                    📋 정산 내역 복사하기
                </button>
            </div>

            <!-- 클랜별 분배 테이블 -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                ${dodukSection.html}
                ${byteSection.html}
            </div>
        </div>
    `;
}

function copyDiaResult() {
    if (!lastDiaCopyText) return;
    navigator.clipboard.writeText(lastDiaCopyText)
        .then(() => alert("정산 내역이 클립보드에 복사되었습니다!"))
        .catch(() => alert("복사에 실패했습니다. 브라우저 권한을 확인해 주세요."));
}


// ==========================================
// 📌 8. 전체 화면 렌더링
// ==========================================

function getRoleBadgeClass(role) {
    switch (role) {
        case "메인 관리자": return "bg-red-900/50 text-red-400 border-red-600";
        case "마스터": return "bg-amber-900/50 text-gold border-amber-600";
        case "부마스터": return "bg-blue-900/50 text-cyanAccent border-blue-600";
        case "정예": return "bg-purple-900/50 text-purple-300 border-purple-600";
        default: return "bg-gray-800 text-gray-300 border-gray-700";
    }
}

function renderApp() {
    const authModal = document.getElementById("authModal");
    const mainApp = document.getElementById("mainApp");

    if (!currentUser) {
        authModal.classList.remove("hidden");
        mainApp.classList.add("hidden");
        return;
    }

    authModal.classList.add("hidden");
    mainApp.classList.remove("hidden");

    const isMainAdmin = currentUser.role === "메인 관리자";
    const canManage = isManager();
    const canDeleteNotice = ["메인 관리자", "마스터"].includes(currentUser.role);

    document.getElementById("userDisplayName").innerText = currentUser.username;
    document.getElementById("userDisplayRole").innerText = currentUser.role;

    document.querySelectorAll(".admin-col").forEach(el => el.classList.toggle("hidden", !canManage));
    document.getElementById("adminNoticeForm").classList.toggle("hidden", !canManage);

    renderAttendance();

    // 1) 대시보드 통계
    const members = getVisibleMembers();
    const totalCp = members.reduce((acc, cur) => acc + (cur.cp || 0), 0);
    document.getElementById("dashTotalMembers").innerText = `${members.length} 명`;
    document.getElementById("dashTotalCp").innerText = totalCp.toLocaleString();
    document.getElementById("dashAvgCp").innerText = members.length
        ? Math.round(totalCp / members.length).toLocaleString()
        : "0";

    // 2) 클랜원 명단 테이블
    const tableBody = document.getElementById("memberTableBody");
    tableBody.innerHTML = members.map(m => {
        const safeName = escapeHtml(m.username);
        const currentClan = m.clan || "";
        const safeClan = escapeHtml(currentClan || "미지정");
        const safeClass = escapeHtml(m.class);
        const safeRole = escapeHtml(m.role);
        const badgeColor = getRoleBadgeClass(m.role);
        const clanBadgeColor = currentClan === CLAN_OPTIONS[0]
            ? "bg-cyanAccent/15 text-cyanAccent border-cyanAccent/40"
            : currentClan === CLAN_OPTIONS[1]
                ? "bg-amber-500/15 text-gold border-amber-500/40"
                : "bg-gray-800 text-gray-400 border-gray-700";

        return `
            <tr class="hover:bg-gray-800/50">
                <td class="p-3 font-bold text-white">${safeName}</td>
                <td class="p-3 text-xs">
                    ${canManage ? `
                        <select data-username="${safeName}" onchange="changeMemberClan(this.dataset.username, this.value)"
                            class="text-xs border border-gray-700 rounded p-1 outline-none">
                            ${!currentClan ? `<option value="" disabled selected>미지정</option>` : ""}
                            ${CLAN_OPTIONS.map(clan => `
                                <option value="${escapeHtml(clan)}" ${currentClan === clan ? "selected" : ""}>${escapeHtml(clan)}</option>
                            `).join("")}
                        </select>
                    ` : `
                        <span class="${clanBadgeColor} px-2 py-1 rounded border font-semibold">${safeClan}</span>
                    `}
                </td>
                <td class="p-3 text-xs">
                    ${canManage ? `
                        <select data-username="${safeName}" onchange="changeMemberClass(this.dataset.username, this.value)"
                            class="text-xs border border-gray-700 rounded p-1 outline-none">
                            ${!CLASS_OPTIONS.includes(m.class) ? `<option value="${safeClass}" selected>${safeClass}</option>` : ""}
                            ${CLASS_OPTIONS.map(cls => `
                                <option value="${escapeHtml(cls)}" ${m.class === cls ? "selected" : ""}>${escapeHtml(cls)}</option>
                            `).join("")}
                        </select>
                    ` : `
                        <span>${safeClass}</span>
                    `}
                </td>
                <td class="p-3 font-mono text-gold">
                    ${canManage && m.username !== MAIN_ADMIN_ID ? `
                        <input type="number" value="${m.cp || 0}" data-username="${safeName}"
                            onchange="updateMemberCp(this.dataset.username, this.value)"
                            class="w-28 bg-darkBg border border-gray-700 rounded p-1 text-xs text-gold outline-none focus:border-cyanAccent">
                    ` : `<span>${(m.cp || 0).toLocaleString()}</span>`}
                </td>
                <td class="p-3 text-xs">
                    <span class="${badgeColor} px-2 py-1 rounded border font-semibold">${safeRole}</span>
                </td>
                ${canManage ? `
                    <td class="p-3 text-right space-x-2">
                        ${m.username !== MAIN_ADMIN_ID ? `
                            <select data-username="${safeName}" onchange="changeMemberRole(this.dataset.username, this.value)" class="text-xs border border-gray-700 rounded p-1 outline-none">
                                <option value="" disabled selected>등급 변경</option>
                                <option value="마스터">마스터 (1명)</option>
                                <option value="부마스터">부마스터 (최대 2명)</option>
                                <option value="정예">정예</option>
                                <option value="일반">일반</option>
                            </select>
                            <button data-username="${safeName}" onclick="resetMemberPassword(this.dataset.username)" class="text-xs text-cyanAccent hover:text-cyan-300 ml-1">비번초기화</button>
                            ${isMainAdmin ? `<button data-username="${safeName}" onclick="deleteMember(this.dataset.username)" class="text-xs text-red-400 hover:text-red-300 ml-1">삭제</button>` : ""}
                        ` : `<span class="text-xs text-gray-500">최고 관리자</span>`}
                    </td>
                ` : ""}
            </tr>
        `;
    }).join("");

    // 3) 공지사항 목록
    const notices = state.notices;
    const dashNoticeContainer = document.getElementById("dashNoticeContainer");
    dashNoticeContainer.innerHTML = notices.length > 0
        ? notices.slice(0, 3).map(n => `
            <div class="border-b border-gray-800 pb-2">
                <div class="font-bold text-cyanAccent">${escapeHtml(n.title)}</div>
                <div class="text-xs text-gray-400 mt-0.5">${escapeHtml(n.content)}</div>
            </div>
        `).join("")
        : `<p class="text-gray-500">등록된 공지사항이 없습니다.</p>`;

    const noticeList = document.getElementById("noticeList");
    noticeList.innerHTML = notices.length > 0
        ? notices.map(n => `
            <div class="border-b border-gray-800 pb-3 flex justify-between items-start">
                <div>
                    <h4 class="font-bold text-white">${escapeHtml(n.title)}</h4>
                    <p class="text-sm text-gray-400 mt-1">${escapeHtml(n.content)}</p>
                </div>
                ${canDeleteNotice ? `<button onclick="deleteNotice(${n.id})" class="text-xs text-red-400 hover:text-red-300 ml-4">삭제</button>` : ""}
            </div>
        `).join("")
        : `<p class="text-sm text-gray-500">등록된 공지사항이 없습니다.</p>`;

    if (window.lucide) lucide.createIcons();
}


// ==========================================
// 📌 9. HTML 이벤트용 전역 함수 등록
// ==========================================

Object.assign(window, {
    switchAuthTab,
    handleSignup,
    handleLogin,
    handleLogout,
    switchTab,
    openAttendanceEditModal,
    stepEditAttendance,
    updateEditAttendancePreview,
    closeAttendanceEditModal,
    saveMemberAttendanceEdit,
    renderSelectedHistory,
    deleteSelectedHistory,
    toggleSingleOpen,
    toggleAttendance,
    changeMemberRole,
    changeMemberClass,
    updateMemberCp,
    changeMemberClan,
    resetAllAttendance,
    resetMemberPassword,
    deleteMember,
    addNotice,
    deleteNotice,
    toggleAttendancePwVisibility,
    copyDiaResult,
    calculateDia
});
