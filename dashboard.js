// Live Search Filter on Admin Dashboard
function filterTable() {
    const input = document.getElementById("searchInput");
    if (!input) return;

    const query = input.value.toLowerCase();
    const rows = document.querySelectorAll("#applicationsTable tbody tr");
    rows.forEach(row => {
        row.style.display = row.textContent.toLowerCase().includes(query) ? "" : "none";
    });
}

// Simulate Admin Approve / Reject action on pending thread row
function updateRowStatus(status) {
    const row = document.getElementById("row-103");
    if (!row) return;

    row.querySelector(".thread-cell").textContent = "false (Done)";
    const pillClass = status === "Approved" ? "pill-approved" : "pill-rejected";
    row.querySelector(".status-cell").innerHTML = `<span class="pill ${pillClass}">${status}</span>`;
}
