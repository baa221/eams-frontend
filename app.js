const API_URL = 'https://eams-project.onrender.com/api';


let lastRepliedCount = 0;
let activeReplyId = null;

document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const user_id = document.getElementById('loginUserId').value.trim();
  const password = document.getElementById('loginPassword').value;
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id, password })
  });
  const data = await res.json();
  if (res.ok) {
    localStorage.setItem('user', JSON.stringify(data.user));
    routeDashboard();
  } else {
    alert(data.error || 'Invalid User ID or Password');
  }
});

function routeDashboard() {
  const user = JSON.parse(localStorage.getItem('user'));
  if (!user) return;
  document.getElementById('authSection').classList.add('hidden');
  document.getElementById('logoutBtn').classList.remove('hidden');

  if (user.role === 'admin') {
    document.getElementById('adminDashboard').classList.remove('hidden');
    document.getElementById('adminName').textContent = user.full_name;
    document.getElementById('adminCode').textContent = user.user_id;
    fetchEmployeesList();
    fetchAllMessages();
    fetchAllAttendance();
  } else {
    document.getElementById('employeeDashboard').classList.remove('hidden');
    document.getElementById('empName').textContent = user.full_name;
    document.getElementById('empCode').textContent = user.user_id;
    document.getElementById('empDept').textContent = user.department;
    fetchMyAttendance();
    fetchMyMessages();
  }
}

document.getElementById('addEmployeeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    user_id: document.getElementById('newEmpCode').value.trim(),
    full_name: document.getElementById('newEmpName').value.trim(),
    department: document.getElementById('newEmpDept').value.trim(),
    password: document.getElementById('newEmpPass').value
  };
  const res = await fetch(`${API_URL}/employees`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (res.ok) {
    alert('Employee created!');
    e.target.reset();
    fetchEmployeesList();
  } else {
    alert('Failed to create employee');
  }
});
async function fetchEmployeesList() {
  const res = await fetch(`${API_URL}/employees`);
  const list = await res.json();
  document.getElementById('employeesListBody').innerHTML = list.map(emp => {
    const delBtn = emp.role === 'admin'
      ? '<span style="color:#64748b; font-size:0.85rem;">Protected</span>'
      : `<button onclick="deleteEmployee('${emp.user_id}')" style="background:#ef4444; color:white; border:none; padding:5px 10px; border-radius:4px; cursor:pointer;">Delete</button>`;
    return `<tr><td><strong>${emp.user_id}</strong></td><td>${emp.full_name}</td><td>${emp.department}</td><td>${emp.role}</td><td>${delBtn}</td></tr>`;
  }).join('');
}

async function deleteEmployee(userId) {
  if (!confirm(`Are you sure you want to delete employee ${userId}?`)) return;
  const res = await fetch(`${API_URL}/employees/${userId}`, { method: 'DELETE' });
  if (res.ok) {
    alert(`Employee ${userId} deleted!`);
    fetchEmployeesList();
    fetchAllAttendance();
    fetchAllMessages();
  }
}


document.getElementById('sendMessageForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const user = JSON.parse(localStorage.getItem('user'));
  const res = await fetch(`${API_URL}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      employee_id: user.id,
      user_id: user.user_id,
      full_name: user.full_name,
      subject: document.getElementById('msgSubject').value.trim(),
      message: document.getElementById('msgBody').value.trim()
    })
  });
  if (res.ok) {
    alert('Request submitted!');
    e.target.reset();
    fetchMyMessages();
  }
});
async function fetchMyMessages() {
  const user = JSON.parse(localStorage.getItem('user'));
  const res = await fetch(`${API_URL}/messages/my/${user.id}`);
  const msgs = await res.json();
  let replied = 0;

  document.getElementById('empMessagesList').innerHTML = msgs.map(m => {
    if (m.reply) replied++;
    const isNotice = m.message === 'Sent by Admin';
    return `<div class="msg-card ${isNotice ? 'notice-card' : ''}">
      <div class="msg-header">
        <span><strong>${isNotice ? 'Official Admin Notice' : 'My Request'}</strong> • ${m.created_at}</span>
        <button onclick="deleteMessage(${m.id})" style="background:#ef4444; color:white; border:none; padding:4px 10px; border-radius:4px; cursor:pointer;">Delete</button>
      </div>
      <div class="msg-subject">${m.subject.replace('[Admin Notice] ', '')}</div>
      ${isNotice ? `<div class="msg-reply-box">${m.reply}</div>` : `
        <div class="msg-text">${m.message}</div>
        ${m.reply ? `<div class="msg-reply-box"><strong>Admin Reply:</strong>\n${m.reply}</div>` : '<em style="color:#64748b;">Status: Awaiting Admin reply...</em>'}
      `}
    </div>`;
  }).join('') || '<p style="color:#64748b;">No messages yet.</p>';

  lastRepliedCount = replied;
  const seenCount = parseInt(localStorage.getItem(`seen_${user.user_id}`) || '0');
  const unread = Math.max(0, replied - seenCount);
  const badge = document.getElementById('empNotifBadge');
  badge.textContent = unread;
  badge.classList.toggle('hidden', unread === 0);
}

async function fetchAllMessages() {
  const res = await fetch(`${API_URL}/messages`);
  const msgs = await res.json();
  let pending = 0;

  document.getElementById('adminMessagesList').innerHTML = msgs.map(m => {
    if (!m.reply) pending++;
    const isNotice = m.message === 'Sent by Admin';
    const safePreview = `${m.full_name} (${m.user_id}): ${m.subject}`.replace(/'/g, "\\'");
    return `<div class="msg-card ${isNotice ? 'notice-card' : ''}">
      <div class="msg-header">
        <span><strong>${isNotice ? 'Notice To:' : 'From:'}</strong> ${m.full_name} (${m.user_id}) • ${m.created_at}</span>
        <div>
          ${!m.reply ? `<button onclick="openReplyModal(${m.id}, '${safePreview}')" style="background:#2563eb; color:white; border:none; padding:5px 12px; border-radius:4px; cursor:pointer; margin-right:6px;">Reply</button>` : ''}
          <button onclick="deleteMessage(${m.id})" style="background:#ef4444; color:white; border:none; padding:5px 10px; border-radius:4px; cursor:pointer;">Delete</button>
        </div>
      </div>
      <div class="msg-subject">${m.subject.replace('[Admin Notice] ', '')}</div>
      ${isNotice ? `<div class="msg-reply-box">${m.reply}</div>` : `
        <div class="msg-text">${m.message}</div>
        ${m.reply ? `<div class="msg-reply-box"><strong>Your Reply:</strong>\n${m.reply}</div>` : '<em style="color:#ea580c;">Pending Reply</em>'}
      `}
    </div>`;
  }).join('') || '<p style="color:#64748b;">No employee requests or notices yet.</p>';

  const badge = document.getElementById('adminNotifBadge');
  badge.textContent = pending;
  badge.classList.toggle('hidden', pending === 0);
}

function openReplyModal(id, preview) {
  activeReplyId = id;
  document.getElementById('modalRequestPreview').textContent = preview;
  document.getElementById('modalReplyText').value = '';
  document.getElementById('replyModal').classList.remove('hidden');
}

function closeReplyModal() {
  activeReplyId = null;
  document.getElementById('replyModal').classList.add('hidden');
}

async function submitModalReply() {
  const reply = document.getElementById('modalReplyText').value.trim();
  if (!reply || !activeReplyId) return;
  await fetch(`${API_URL}/messages/${activeReplyId}/reply`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reply })
  });
  closeReplyModal();
  fetchAllMessages();
}

async function deleteMessage(id) {
  if (!confirm('Delete this message?')) return;
  await fetch(`${API_URL}/messages/${id}`, { method: 'DELETE' });
  const user = JSON.parse(localStorage.getItem('user'));
  user.role === 'admin' ? fetchAllMessages() : fetchMyMessages();
}

document.getElementById('adminSendForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await fetch(`${API_URL}/admin-messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      target_user_id: document.getElementById('targetEmpId').value.trim(),
      subject: document.getElementById('adminMsgSubject').value.trim(),
      message: document.getElementById('adminMsgBody').value.trim()
    })
  });
  const data = await res.json();
  if (res.ok) {
    alert(data.message);
    e.target.reset();
    fetchAllMessages();
  } else {
    alert(data.error || 'Failed to send notice');
  }
});

async function checkIn() {
  const user = JSON.parse(localStorage.getItem('user'));
  const res = await fetch(`${API_URL}/attendance/checkin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ employee_id: user.id })
  });
  const data = await res.json();
  alert(res.ok ? 'Checked in!' : data.error);
  fetchMyAttendance();
}

async function checkOut() {
  const user = JSON.parse(localStorage.getItem('user'));
  const res = await fetch(`${API_URL}/attendance/checkout`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ employee_id: user.id })
  });
  const data = await res.json();
  alert(res.ok ? 'Checked out!' : data.error);
  fetchMyAttendance();
}

async function fetchMyAttendance() {
  const user = JSON.parse(localStorage.getItem('user'));
  const res = await fetch(`${API_URL}/attendance/my/${user.id}`);
  const rows = await res.json();
  document.getElementById('empAttendanceBody').innerHTML = rows.map(r =>
    `<tr><td>${r.date}</td><td>${r.check_in || '-'}</td><td>${r.check_out || '-'}</td><td>${r.status}</td></tr>`
  ).join('');
}

async function fetchAllAttendance() {
  const res = await fetch(`${API_URL}/attendance`);
  const rows = await res.json();
  document.getElementById('adminAttendanceBody').innerHTML = rows.map(r =>
    `<tr><td>${r.user_id}</td><td>${r.full_name}</td><td>${r.department}</td><td>${r.date}</td><td>${r.check_in || '-'}</td><td>${r.check_out || '-'}</td><td>${r.status}</td></tr>`
  ).join('');
}

function switchEmpTab(tab) {
  const user = JSON.parse(localStorage.getItem('user'));
  document.getElementById('empAttendanceSection').classList.toggle('hidden', tab !== 'attendance');
  document.getElementById('empRequestsSection').classList.toggle('hidden', tab === 'attendance');
  document.getElementById('empTabAttendance').classList.toggle('active', tab === 'attendance');
  document.getElementById('empTabRequests').classList.toggle('active', tab !== 'attendance');
  if (tab !== 'attendance') {
    fetchMyMessages().then(() => {
      localStorage.setItem(`seen_${user.user_id}`, lastRepliedCount);
      document.getElementById('empNotifBadge').classList.add('hidden');
    });
  }
}

function switchAdminTab(tab) {
  document.getElementById('adminMainSection').classList.toggle('hidden', tab !== 'main');
  document.getElementById('adminRequestsSection').classList.toggle('hidden', tab === 'main');
  document.getElementById('adminTabMain').classList.toggle('active', tab === 'main');
  document.getElementById('adminTabRequests').classList.toggle('active', tab !== 'main');
  if (tab !== 'main') fetchAllMessages();
}

function logout() {
  localStorage.removeItem('user');
  location.reload();
}

if (localStorage.getItem('user')) routeDashboard();
