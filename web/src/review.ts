import './assets/style.css';
import $ from 'jquery';
import {
    getMe, getCookie,
    getSubmissions, scoreSubmission, User, renderRoleSwitcher,
    Submission, deleteSubmission, addComment,
} from './api';

import { esc as escHtml, fmtDate, scoreBadge, accessDenied, renderCommentThread, renderHeaderStatus, renderSource, renderVerificationPills, sortSubmissions } from './utils';
import instructionsHtml from './assets/instructions.html';

let allSugs: Submission[] = [];
let filterPool: Submission[] = [];
let curFilter = 'pending';
let curSort = 'random';
let currentUser: User | null = null;
let abortController: AbortController | null = null;

$(async () => {
    $('#instructions-box').html(instructionsHtml);
    if (!getCookie('ltb_token')) { window.location.href = 'index.html'; return; }

    curFilter = String($('#filter-status').val() || 'pending');
    curSort = String($('#filter-sort').val() || 'random');

    try {
        currentUser = await getMe();
        renderHeaderStatus(currentUser);
        renderRoleSwitcher(currentUser.roles);
        if (!currentUser.roles.includes('reviewer')) {
            accessDenied(currentUser.roles, 'reviewer');
            return;
        }
        $('#sen-info').text(currentUser.username);

        if (currentUser.roles.includes('admin')) {
            $('#admin-mode-checkbox').on('change', loadSubmissions);
            $('#admin-filters-container').css('display', 'flex');
        }
    } catch {
        window.location.href = 'index.html';
        return;
    }

    await loadSubmissions();

    // Status filter dropdown
    $('#filter-status').on('change', function () {
        curFilter = String($(this).val());
        loadSubmissions();
    });

    // Sort filter dropdown
    $('#filter-sort').on('change', function () {
        curSort = String($(this).val());
        renderList();
    });

    // Language / user filter selects
    $('#filter-source-lang, #filter-target-lang, #filter-user, #filter-min-rules, #filter-max-rules, #filter-min-pass-rate, #filter-max-pass-rate, #filter-min-avg-pass-rate, #filter-max-avg-pass-rate, #filter-min-rule-len, #filter-max-rule-len').on('change', loadSubmissions);

    $('#sen-list').on('input', '.comment-input', function () {
        const id = parseInt(String($(this).closest('.sug-item').attr('id')?.replace('sug-', '')));
        const text = String($(this).val() ?? '').trim();
        const $item = $(`#sug-${id}`);
        if (text) {
            $item.find('.score-btn[data-action="return"]').text('Comment & return submission');
            $item.find('.score-btn[data-action="accept"]').text('Comment & accept submission');
        } else {
            $item.find('.score-btn[data-action="return"]').text('Return submission');
            $item.find('.score-btn[data-action="accept"]').text('Accept submission');
        }
    });

    $('#sen-list').on('click', '.score-btn:not(.comment-send-btn)', async function () {
        if ($(this).prop('disabled')) return;
        const id = parseInt(String($(this).data('id')));
        const action = String($(this).data('action')) as 'return' | 'accept' | 'comment';
        if (!['return', 'accept', 'comment'].includes(action)) return;
        if (action === 'comment') {
            // Toggle inline comment box instead of using prompt()
            const $box = $(`#comment-box-${id}`);
            const visible = $box.css('display') !== 'none';
            $box.css('display', visible ? 'none' : 'flex');
            if (!visible) {
                $box.find('.comment-input').trigger('focus');
                $(this).hide();
                $(`#sug-${id} .comment-send-btn`).css('display', 'inline-block');
            }
            return;
        }

        const isActive = $(this).hasClass('active');
        const targetAction = isActive ? 'pending' : action;

        const $input = $(`#comment-box-${id} .comment-input`);
        const commentText = String($input.val() ?? '').trim();

        try {
            if (commentText && targetAction !== 'pending') {
                $(this).prop('disabled', true).text('Sending…');
                await addComment(id, commentText);
                const sug = allSugs.find(s => s.id === id);
                if (sug) {
                    if (!sug.comments) sug.comments = [];
                    sug.comments.push({ author: currentUser!.username, author_name: currentUser!.name, text: commentText, created_at: new Date().toISOString().slice(0, 16).replace('T', ' ') });
                }
                $input.val('');
                if (sug) {
                    $(`#comment-thread-${id}`).html(renderCommentThreadWrap(sug.comments));
                }
                
                $(`#sug-${id} .score-btn[data-action="return"]`).text('Return submission');
                $(`#sug-${id} .score-btn[data-action="accept"]`).text('Accept submission');
                $(this).prop('disabled', false).text(targetAction === 'return' ? 'Return submission' : 'Accept submission');
            }

            await scoreSubmission(id, targetAction);
            const status = targetAction === 'accept' ? 'accept' : (targetAction === 'return' ? 'return' : 'pending');
            const sug = allSugs.find(s => s.id === id);
            if (sug) { 
                sug.status = status; 
                if (!sug.comments) sug.comments = [];
                sug.comments.push({ author: currentUser!.username, author_name: currentUser!.name, text: targetAction.toUpperCase(), created_at: new Date().toISOString().slice(0, 16).replace('T', ' ') });
                $(`#comment-thread-${id}`).html(renderCommentThreadWrap(sug.comments));
            }
            const $item = $(`#sug-${id}`);
            $item.find('.score-btn').removeClass('active');
            if (targetAction !== 'pending') {
                $(this).addClass('active');
            }
            $item.find('.sug-meta .badge').replaceWith(scoreBadge(status, (sug?.comments?.length ?? 0) > 0));
        } catch (e: any) { 
            alert(`Failed to save: ${e}`);
            if ($(this).prop('disabled')) {
                $(this).prop('disabled', false).text(targetAction === 'return' ? 'Comment & return' : 'Comment & accept');
            }
        }
    });

    // Send comment from inline box
    $('#sen-list').on('click', '.comment-send-btn', async function () {
        const id = parseInt(String($(this).data('id')));
        const $input = $(`#comment-box-${id} .comment-input`);
        const text = String($input.val() ?? '').trim();
        if (!text) return;

        $(this).prop('disabled', true).text('Sending…');
        try {
            await addComment(id, text);
            const sug = allSugs.find(s => s.id === id);
            if (sug) {
                if (!sug.comments) sug.comments = [];
                sug.comments.push({ author: currentUser!.username, author_name: currentUser!.name, text, created_at: new Date().toISOString().slice(0, 16).replace('T', ' ') });
            }
            $input.val('');
            if (sug) {
                $(`#sug-${id} .sug-meta .badge`).replaceWith(scoreBadge(sug.status, true));
                $(`#comment-thread-${id}`).html(renderCommentThreadWrap(sug.comments));
            }
        } catch (e: any) { alert(`Failed to save: ${e}`); }
        $(this).prop('disabled', false).text('Send comment');
    });

    // Delete submission (admin only)
    $('#sen-list').on('click', '.delete-btn', async function () {
        const id = parseInt(String($(this).data('id')));
        if (!confirm(`Are you sure you want to delete submission #${id}? In most cases you should return with a reason for return so that the contributor can fix their submission.`)) return;

        try {
            await deleteSubmission(id);
            allSugs = allSugs.filter(s => s.id !== id);
            $(`#sug-${id}`).fadeOut(250, function () {
                $(this).remove();
                if (!$('#sen-list .sug-item').length) {
                    $('#sen-list').html('<div class="empty">No submissions here</div>');
                }
            });
        } catch (err) {
            alert('Failed to delete: ' + err);
        }
    });
});

async function loadSubmissions(): Promise<void> {
    if (abortController) {
        abortController.abort();
    }
    abortController = new AbortController();
    const signal = abortController.signal;

    $('#sen-list').html('<div class="empty">Loading…</div>');
    const sourceLangVal = String($('#filter-source-lang').val() ?? '');
    const targetLangVal = String($('#filter-target-lang').val() ?? '');
    const userFilter = String($('#filter-user').val() ?? '');
    
    let source_langs = sourceLangVal ? [sourceLangVal] : [];
    let target_langs = targetLangVal ? [targetLangVal] : [];
    
    const minRulesVal = parseInt(String($('#filter-min-rules').val() || '0'));
    const maxRulesVal = parseInt(String($('#filter-max-rules').val()));
    const minPassRateVal = parseFloat(String($('#filter-min-pass-rate').val() || '0'))/100;
    const maxPassRateVal = parseFloat(String($('#filter-max-pass-rate').val()))/100;
    const minAvgPassRateVal = parseFloat(String($('#filter-min-avg-pass-rate').val() || '0'))/100;
    const maxAvgPassRateVal = parseFloat(String($('#filter-max-avg-pass-rate').val()))/100;
    const minRuleLenVal = parseInt(String($('#filter-min-rule-len').val() || '0'));
    const maxRuleLenVal = parseInt(String($('#filter-max-rule-len').val() || '0'));

    const mode = (currentUser?.roles.includes('admin') && $('#admin-mode-checkbox').is(':checked')) ? 'admin' : 'reviewer';

    try {
        allSugs = await getSubmissions(mode, {
            status: curFilter as 'pending' | 'accepted_or_returned' | 'accepted' | 'returned' | 'all',
            source_langs: source_langs,
            target_langs: target_langs,
            username: userFilter,
            min_rules: isNaN(minRulesVal) ? 0 : minRulesVal,
            max_rules: isNaN(maxRulesVal) ? undefined : maxRulesVal,
            min_pass_rate: isNaN(minPassRateVal) ? 0 : minPassRateVal,
            max_pass_rate: isNaN(maxPassRateVal) ? undefined : maxPassRateVal,
            min_avg_pass_rate: isNaN(minAvgPassRateVal) ? 0 : minAvgPassRateVal,
            max_avg_pass_rate: isNaN(maxAvgPassRateVal) ? undefined : maxAvgPassRateVal,
            min_rule_length: isNaN(minRuleLenVal) ? 0 : minRuleLenVal,
            max_rule_length: isNaN(maxRuleLenVal) ? 0 : maxRuleLenVal,
        }, signal);
        populateFilters();
        renderList();
    } catch (e) {
        if (e === 'abort') return;
        $('#sen-list').html('<div class="empty">Failed to load submissions</div>');
    }
}

function populateFilters(): void {
    const sourceLangVal = String($('#filter-source-lang').val() ?? '');
    const targetLangVal = String($('#filter-target-lang').val() ?? '');
    const userVal = String($('#filter-user').val() ?? '');

    // Keep a full snapshot, refreshed only when nothing is filtered. Each
    // dropdown lists the values available under the OTHER active filters, so
    // its own selection never collapses it (#210) but irrelevant options hide.
    if (!sourceLangVal && !targetLangVal && !userVal) {
        filterPool = allSugs;
    }

    const matches = (s: Submission, self: string) =>
        (self === 'source' || !sourceLangVal || s.source_lang === sourceLangVal) &&
        (self === 'target' || !targetLangVal || s.target_lang === targetLangVal) &&
        (self === 'user' || !userVal || s.username === userVal);

    const sourceLangs = [...new Set([...(sourceLangVal ? [sourceLangVal] : []), ...filterPool.filter(s => matches(s, 'source')).map(s => s.source_lang)])].sort();
    const targetLangs = [...new Set([...(targetLangVal ? [targetLangVal] : []), ...filterPool.filter(s => matches(s, 'target')).map(s => s.target_lang)])].sort();
    const users = [...new Set([...(userVal ? [userVal] : []), ...filterPool.filter(s => matches(s, 'user')).map(s => s.username)])].sort();
    const nameOf = (u: string) => filterPool.find(s => s.username === u)?.name || u;

    $('#filter-source-lang').html('<option value="">All Source Languages</option>' +
        sourceLangs.map(l => `<option value="${escHtml(l)}"${l === sourceLangVal ? ' selected' : ''}>${escHtml(l)}</option>`).join(''));
    $('#filter-target-lang').html('<option value="">All Target Languages</option>' +
        targetLangs.map(l => `<option value="${escHtml(l)}"${l === targetLangVal ? ' selected' : ''}>${escHtml(l)}</option>`).join(''));
    $('#filter-user').html('<option value="">All Users</option>' +
        users.map(u => `<option value="${escHtml(u)}"${u === userVal ? ' selected' : ''}>${escHtml(nameOf(u))}</option>`).join(''));
}

function renderList(): void {
    const $el = $('#sen-list');
    if (!allSugs.length) { $el.html('<div class="empty">No submissions here</div>'); return; }
    sortSubmissions(allSugs, curSort, currentUser!.username);
    $el.html(allSugs.map(renderSug).join(''));
}

function renderCommentThreadWrap(comments: Submission['comments']): string {
    return renderCommentThread(comments, currentUser!.username);
}

function renderSug(s: Submission): string {
    const scoreActions: Array<['return' | 'accept', string, string]> = [
        ['return', '#ef4444', 'Return submission'],
        ['accept', '#22c55e', 'Accept submission'],
    ];
    const isOwner = s.username === currentUser!.username;
    const isAdmin = currentUser!.roles.includes('admin');
    const canScore = !(isOwner && !isAdmin);

    const scoreBtns = scoreActions.map(([action, color, label]) => {
        const act = (action === 'accept' && s.status === 'accept') || (action === 'return' && s.status === 'return') ? ' active' : '';
        const style = canScore
            ? `style="background:${color};color:#fff"`
            : `style="background:${color};color:#fff;opacity:0.3;cursor:not-allowed"`;
        const disabled = canScore ? '' : ' disabled';
        return `<button class="score-btn${act}" ${style}${disabled} data-id="${s.id}" data-action="${action}">${label}</button>`;
    }).join('');
    const deleteBtn = currentUser?.roles.includes('admin')
        ? `<button class="delete-btn btn-underlined" style="margin-left:8px;font-size:0.8em" data-id="${s.id}">Delete submission</button>`
        : '';
    const commentBtn = `<button class="score-btn" style="background:#64748b;color:#fff;margin-left:auto" data-id="${s.id}" data-action="comment">Comment submission</button>`;
    const sendBtn = `<button class="score-btn comment-send-btn" style="background:#64748b;color:#fff;display:none;margin-left:auto" data-id="${s.id}">Send comment</button>`;
    const btns = scoreBtns + deleteBtn + commentBtn + sendBtn;


    const trRows = s.translations.map(t => {
        const badge = Array.isArray(t.verified)
            ? renderVerificationPills(t.verified, s.verification_rules)
            : '';
        return `<div class="translation-result-row">
          <span class="api-name">${escHtml(t.model)}</span>
          <div class="tr-display">${escHtml(t.translation)}</div>
          <div style="display: flex; gap: 4px; flex-wrap: wrap;">${badge}</div>
        </div>`;
    }).join('');

    const ruleRows = s.verification_rules.map(r => {
        return `<div class="sug-box" style="margin-bottom:4px; font-size: 0.9em;">
            <div class="lbl"">VERIFICATION</div>
            ${escHtml(r)}
        </div>`;
    }).join('');

    return `<div class="sug-item" id="sug-${s.id}">
        <div class="sug-meta">#${s.id} &middot; <b>${escHtml(s.name || s.username)}</b> &middot; ${escHtml(s.source_lang)}&rarr;${escHtml(s.target_lang)} &middot; ${fmtDate(s.created_at)} &middot; ${scoreBadge(s.status, (s.comments?.length ?? 0) > 0)}</div>
        <div class="sug-box" style="margin-bottom:8px"><div class="lbl">INPUT</div>${renderSource(s)}</div>
        <div style="margin-bottom:8px">${trRows}</div>
        <div style="margin-bottom:8px">${ruleRows}</div>
        <div id="comment-thread-${s.id}">${renderCommentThreadWrap(s.comments)}</div>
        <div id="comment-box-${s.id}" style="display:none;margin-top:8px;flex-direction:row;align-items:flex-start;gap:6px">
            <textarea class="comment-input" placeholder="Write a comment for the contributor…" rows="2" style="flex:1;margin-bottom:0"></textarea>
        </div>
        <div class="sug-scoring">${btns}</div>
    </div>`;
}
