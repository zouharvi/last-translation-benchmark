import $ from 'jquery';

// ---------- Types ----------

export interface Notification {
    created: string;
    type: string;
    status: 'unread' | 'viewed' | 'emailed';
    content: string;
}

export interface User {
    username: string;
    roles: string[];
    quota_used: number;
    quota: number;
    total_accepted: number;
    total_submitted: number;
    name: string;
    affiliation: string;
    email: string;
    credit_consent: boolean;
    notification_consent: boolean;
    notifications: Notification[];
    review_langs?: string[];
}

export interface TranslationEntry {
    model: string;
    translation: string;
    verified: boolean[] | null;
}

export interface Comment {
    author: string;
    author_name?: string;
    text: string;
    created_at: string;
}


export interface Submission {
    id: number;
    user_id: number;
    username: string;
    name?: string;
    source_text: string;
    source_media?: string;
    source_instructions?: string;
    source_lang: string;
    target_lang: string;
    verification_rules: string[];
    translations: TranslationEntry[];
    verification_model: string;
    status: 'pending' | 'accept' | 'return';
    created_at: string;
    comments?: Comment[];
}
export interface ContributorsRow {
    name: string;
    affiliation: string;
    accepted_submissions: number;
}

export interface ContributorsData {
    rows: ContributorsRow[];
    total_submissions: number;
    total_authors: number;
    languages: [string, number][];
}

// ---------- Cookie helpers ----------

function setCookie(name: string, value: string): void {
    const maxAge = 10 * 365 * 24 * 60 * 60; // 10 years (effectively infinite)
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; max-age=${maxAge}; path=/; SameSite=Strict${secure}`;
}

export function getCookie(name: string): string | null {
    const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : null;
}

export function checkUrlAndSetCookies(): void {
    const params = new URLSearchParams(window.location.search);
    const urlUser = params.get('user');
    const urlToken = params.get('token');

    if (urlUser && urlToken) {
        setCookie('ltb_user', urlUser);
        setCookie('ltb_token', urlToken);
        
        const url = new URL(window.location.href);
        url.searchParams.delete('user');
        url.searchParams.delete('token');
        window.history.replaceState({}, document.title, url.toString());
    }
}

// Run immediately on import
checkUrlAndSetCookies();

export function logout(): void {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `ltb_token=; max-age=0; path=/; SameSite=Strict${secure}`;
    document.cookie = `ltb_user=; max-age=0; path=/; SameSite=Strict${secure}`;
    window.location.href = '/';
}

// ---------- Generic fetch ----------

function apiCall<T>(method: string, url: string, data?: object, signal?: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const settings: JQuery.AjaxSettings = {
            url,
            method,
            contentType: 'application/json',
            dataType: 'json',
            success: (x: T) => resolve(x),
            error: (xhr: JQuery.jqXHR, textStatus) => {
                if (textStatus === 'abort') {
                    reject('abort');
                    return;
                }
                let detail = (xhr.responseJSON as any)?.detail;
                if (detail !== undefined && typeof detail !== 'string') {
                    detail = JSON.stringify(detail);
                }
                reject(detail ?? 'Request failed');
            },
        };
        if (data !== undefined) settings.data = JSON.stringify(data);
        const jqXHR = $.ajax(settings);
        if (signal) {
            signal.addEventListener('abort', () => jqXHR.abort());
        }
    });
}

// ---------- API calls ----------

export function getMe() {
    return apiCall<User>('GET', 'api/me');
}

export function translate(text: string, source_lang: string, target_lang: string, source_media?: string, source_instructions?: string) {
    return apiCall<{
        results: Array<{ model: string; translation: string | null; error: string | null }>;
        quota_used: number;
        quota: number;
    }>('POST', 'api/translate-submission', { text, source_lang, target_lang, source_media, source_instructions });
}



export function verify(
    source_text: string,
    translations: string[],
    verification_rules: string[],
    source_media?: string,
    source_instructions?: string,
) {
    return apiCall<{ results: boolean[][]; detail: string; quota: number; quota_used: number; verification_model: string }>(
        'POST', 'api/verify-submission', { source_text, translations, verification_rules, source_media, source_instructions }
    );
}

export function getSubmissions(
    mode: 'contributor' | 'reviewer' | 'admin' = 'contributor',
    filters?: {
        status?: 'pending' | 'accepted_or_returned' | 'accepted' | 'returned' | 'all';
        source_langs?: string[];
        target_langs?: string[];
        username?: string;
        min_rules?: number;
        max_rules?: number;
        min_pass_rate?: number;
        max_pass_rate?: number;
        min_avg_pass_rate?: number;
        max_avg_pass_rate?: number;
        min_rule_length?: number;
        max_rule_length?: number;
    },
    signal?: AbortSignal
) {
    const query = new URLSearchParams({ mode });
    const status = filters?.status;
    const sourceLangs = filters?.source_langs;
    const targetLangs = filters?.target_langs;
    const username = filters?.username;
    const minRules = filters?.min_rules;
    const maxRules = filters?.max_rules;
    const minPassRate = filters?.min_pass_rate;
    const maxPassRate = filters?.max_pass_rate;
    const minAvgPassRate = filters?.min_avg_pass_rate;
    const maxAvgPassRate = filters?.max_avg_pass_rate;
    const minRuleLength = filters?.min_rule_length;
    const maxRuleLength = filters?.max_rule_length;

    if (status && status.trim() !== '') query.set('status', status);
    if (sourceLangs && sourceLangs.length > 0) sourceLangs.forEach(l => query.append('source_langs', l));
    if (targetLangs && targetLangs.length > 0) targetLangs.forEach(l => query.append('target_langs', l));
    if (username && username.trim() !== '') query.set('username', username);
    if (minRules !== undefined) query.set('min_rules', minRules.toString());
    if (maxRules !== undefined) query.set('max_rules', maxRules.toString());
    if (minPassRate !== undefined) query.set('min_pass_rate', minPassRate.toString());
    if (maxPassRate !== undefined) query.set('max_pass_rate', maxPassRate.toString());
    if (minAvgPassRate !== undefined) query.set('min_avg_pass_rate', minAvgPassRate.toString());
    if (maxAvgPassRate !== undefined) query.set('max_avg_pass_rate', maxAvgPassRate.toString());
    if (minRuleLength !== undefined) query.set('min_rule_length', minRuleLength.toString());
    if (maxRuleLength !== undefined) query.set('max_rule_length', maxRuleLength.toString());
    
    return apiCall<Submission[]>('GET', `api/submissions?${query.toString()}`, undefined, signal);
}

export function getContributors() {
    return apiCall<ContributorsData>('GET', 'api/contributors');
}

export interface LeaderboardEntry {
    id: number;
    submissions: any[];
    info: {
        model_name: string;
        model_size: string;
        model_release: string;
        model_description: string;
        institution: string;
        submitter_email: string;
        mode: string;
        score?: number;
    };
    status: string;
    visibility: string;
}

export function getLeaderboard(status?: string, visibility?: string): Promise<LeaderboardEntry[]> {
    let url = 'api/leaderboard';
    const params = new URLSearchParams();
    if (status) params.append('status', status);
    if (visibility) params.append('visibility', visibility);
    if (params.toString()) url += '?' + params.toString();
    return apiCall<LeaderboardEntry[]>('GET', url);
}

export function fetchLeaderboardResults(mode: string, subset: string, lang1: string, lang2: string): Promise<any> {
    const params = new URLSearchParams({ mode, subset });
    if (lang1) params.append('lang1', lang1);
    if (lang2) params.append('lang2', lang2);
    return apiCall<any>('GET', `api/leaderboard/results?${params.toString()}`);
}

export function updateLeaderboard(id: number, status: string, visibility: string): Promise<void> {
    return apiCall<void>('POST', `api/admin/leaderboard/${id}`, { status, visibility });
}

export function updateLeaderboardInfo(id: number, info: any) {
    return apiCall<void>('PUT', `api/admin/leaderboard/${id}/info`, { info });
}

export function deleteLeaderboard(id: number) {
    return apiCall<void>('DELETE', `api/admin/leaderboard/${id}`);
}

export function createSubmission(data: {
    source_text: string;
    source_media?: string;
    source_instructions?: string;
    source_lang: string;
    target_lang: string;
    verification_rules: string[];
    translations: Array<{ model: string; translation: string; verified: boolean[] | null }>;
    verification_model: string;
}) {
    return apiCall<{ ok: boolean }>('POST', 'api/submissions', data);
}

export function updateSubmission(id: number, data: {
    source_text: string;
    source_media?: string;
    source_instructions?: string;
    source_lang: string;
    target_lang: string;
    verification_rules: string[];
    translations: Array<{ model: string; translation: string; verified: boolean[] | null }>;
    verification_model: string;
}) {
    return apiCall<{ ok: boolean }>('PUT', `api/submissions/${id}`, data);
}

export function deleteSubmission(id: number) {
    return apiCall<{ ok: boolean }>('DELETE', `api/submissions/${id}`);
}


export function scoreSubmission(id: number, action: 'return' | 'accept' | 'pending') {
    return apiCall<{ ok: boolean }>('POST', `api/submissions/${id}/score`, { action });
}

export function updateProfile(data: {
    name: string;
    affiliation: string;
    email: string;
    credit_consent: boolean;
    notification_consent: boolean;
}) {
    return apiCall<{ ok: boolean }>('PUT', 'api/profile', data);
}

export function registerUser(data: {
    name: string;
    affiliation: string;
    email: string;
    credit_consent: boolean;
    notification_consent: boolean;
}) {
    return apiCall<{ ok: boolean }>('POST', 'api/register', data);
}

export function recoverLink(email: string) {
    return apiCall<{ ok: boolean }>('POST', 'api/recover-link', { email });
}

export interface AdminUser {
    id: number;
    username: string;
    roles: string[];
    magic_token: string;
    name: string;
    affiliation: string;
    email: string;
    credit_consent: boolean;
    quota: number;
    quota_used: number;
    total_accepted: number;
    total_submitted: number;
    review_langs: string[];
    last_active: string;
    notification_consent: boolean;
    last_review_reminder?: string | null;
    review_suggestions: ReviewSuggestion[];
}

export interface ReviewSuggestion {
    id: number;
    source_lang: string;
    target_lang: string;
    source_text: string;
    username: string;
    name?: string;
}

export interface AdminOverview {
    users: AdminUser[];
    submissions_without_reviewer: ReviewSuggestion[];
    submissions_total: Record<string, number>;
    pending_languages: Record<string, number>;
}

export function getAdminOverview() {
    return apiCall<AdminOverview>('GET', 'api/admin');
}

export function deleteAdminUser(uid: number) {
    return apiCall<{ ok: boolean }>('DELETE', `api/admin/users/${uid}`);
}

export function adjustAdminQuota(uid: number, delta: number) {
    return apiCall<{ quota: number, quota_used: number }>('POST', `api/admin/users/${uid}/adjust-quota`, { delta });
}

export function updateAdminRoles(uid: number, roles: string[]) {
    return apiCall<AdminUser>('POST', `api/admin/users/${uid}/roles`, { roles });
}

export function updateAdminReviewScope(uid: number, review_langs: string[]) {
    return apiCall<AdminUser>('POST', `api/admin/users/${uid}/review-scope`, { review_langs });
}

export function prepareAdminReviewReminder(uid: number) {
    return apiCall<{ email_body: string, last_review_reminder: string | null }>('GET', `api/admin/users/${uid}/prepare-review-reminder`);
}

export function sendAdminReviewReminder(uid: number, email_body: string) {
    return apiCall<AdminUser>('POST', `api/admin/users/${uid}/send-review-reminder`, { email_body });
}

export function addComment(id: number, comment: string) {
    return apiCall<{ ok: boolean }>('POST', `api/submissions/${id}/comment`, { comment });
}

export function handleNotifications(action: 'view' | 'clear') {
    return apiCall<{ ok: boolean }>('POST', 'api/notifications', { action });
}

// ---------- UI helpers ----------

export function renderRoleSwitcher(roles: string[]): void {
    const container = document.createElement('div');
    container.style.display = 'flex';
    container.style.gap = '8px';
    container.style.marginLeft = '16px';

    if (roles.includes('contributor')) {
        const btn = document.createElement('a');
        btn.textContent = 'Contribute';
        btn.className = 'btn-underlined';
        btn.style.fontSize = '0.85em';
        btn.href = 'contribute';
        container.appendChild(btn);
    }
    if (roles.includes('reviewer')) {
        const btn = document.createElement('a');
        btn.textContent = 'Review';
        btn.className = 'btn-underlined';
        btn.style.fontSize = '0.85em';
        btn.href = 'review';
        container.appendChild(btn);
    }
    if (roles.includes('admin')) {
        const btn = document.createElement('a');
        btn.textContent = 'Admin';
        btn.className = 'btn-underlined';
        btn.style.fontSize = '0.85em';
        btn.href = 'admin';
        container.appendChild(btn);
    }
    const profileBtn = document.createElement('a');
    profileBtn.textContent = 'Profile';
    profileBtn.className = 'btn-underlined';
    profileBtn.style.fontSize = '0.85em';
    profileBtn.href = 'profile';
    container.appendChild(profileBtn);


    const logoutBtn = document.createElement('button');
    logoutBtn.textContent = 'Logout';
    logoutBtn.className = 'btn-underlined';
    logoutBtn.style.fontSize = '0.85em';
    logoutBtn.addEventListener('click', logout);
    container.appendChild(logoutBtn);

    const headerActions = document.querySelector('header > div');
    if (headerActions) {
        headerActions.appendChild(container);
    }
}
