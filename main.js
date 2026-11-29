// 1. Interactive EMI Calculator + Doughnut Chart
function updateEMI() {
    const amountEl = document.getElementById("calcAmount");
    if (!amountEl) return;

    const P = parseFloat(amountEl.value);
    const annualRate = parseFloat(document.getElementById("calcRate").value);
    const years = parseInt(document.getElementById("calcTenure").value);

    document.getElementById("amountVal").textContent = "₹" + P.toLocaleString("en-IN");
    document.getElementById("rateVal").textContent = annualRate + "%";
    document.getElementById("tenureVal").textContent = years + " Years";

    const r = annualRate / 12 / 100;
    const n = years * 12;
    const emi = (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    const totalPayment = emi * n;
    const totalInterest = totalPayment - P;

    document.getElementById("monthlyEmi").textContent = "₹" + Math.round(emi).toLocaleString("en-IN");
    document.getElementById("totalPrincipal").textContent = "₹" + Math.round(P).toLocaleString("en-IN");
    document.getElementById("totalInterest").textContent = "₹" + Math.round(totalInterest).toLocaleString("en-IN");

    const principalPercent = Math.round((P / totalPayment) * 100);
    const chart = document.getElementById("emiChart");
    if (chart) {
        chart.style.background = `conic-gradient(#2563EB 0% ${principalPercent}%, #10B981 ${principalPercent}% 100%)`;
    }
}

// 2. Save Application Data on Submit for Frontend Preview
function handleDemoSubmit(event) {
    if (!validateLoanForm()) {
        event.preventDefault();
        return false;
    }
    const appData = {
        applicantId: document.getElementById("applicantId").value,
        name: document.getElementById("name").value,
        income: parseFloat(document.getElementById("income").value),
        creditScore: parseInt(document.getElementById("creditScore").value),
        loanType: document.getElementById("loanType").value,
        loanAmount: parseFloat(document.getElementById("loanAmount").value),
        tenure: parseInt(document.getElementById("tenure").value)
    };
    sessionStorage.setItem("latestApplication", JSON.stringify(appData));
    return true;
}

// 3. Simulate Java Thread.isAlive() & LoanRejectedException on track-loan.html
function initLoanTracker() {
    const threadBanner = document.getElementById("threadBanner");
    if (!threadBanner) return;

    const saved = sessionStorage.getItem("latestApplication");
    const data = saved ? JSON.parse(saved) : {
        applicantId: "APP-101",
        name: "Aarav Sharma",
        income: 950000,
        creditScore: 780,
        loanType: "HomeLoan",
        loanAmount: 500000,
        tenure: 5
    };

    document.getElementById("displayId").textContent = "Applicant ID: " + data.applicantId;
    document.getElementById("displayName").textContent = data.name;
    document.getElementById("displayType").textContent = data.loanType;

    // Simulate 2-second concurrent thread processing
    setTimeout(() => {
        threadBanner.className = "alert alert-success";
        threadBanner.innerHTML = "<strong>Worker Thread Status (<code>isAlive()</code>):</strong> FALSE — Processing thread completed.";

        const pill = document.getElementById("statusPill");
        const rejectionBanner = document.getElementById("rejectionBanner");

        if (data.creditScore < 650 || data.income < 300000) {
            pill.className = "pill pill-rejected";
            pill.textContent = "Rejected";
            rejectionBanner.style.display = "block";
            rejectionBanner.innerHTML = `<strong>LoanRejectedException:</strong> ${data.creditScore < 650
                    ? "Credit score (" + data.creditScore + ") is below minimum 650."
                    : "Annual income is below ₹3,00,000 minimum."
                }`;
            document.getElementById("displayEmi").textContent = "N/A";
            document.getElementById("displayEligibility").textContent = "Failed";
        } else {
            const rates = { HomeLoan: 8.5, VehicleLoan: 9.5, EducationLoan: 7.5 };
            const r = (rates[data.loanType] || 8.5) / 12 / 100;
            const n = data.tenure * 12;
            const emi = Math.round((data.loanAmount * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1));

            pill.className = "pill pill-approved";
            pill.textContent = "Approved";
            document.getElementById("displayEmi").textContent = "₹" + emi.toLocaleString("en-IN") + " / month";
            document.getElementById("displayEligibility").textContent = "Passed";
        }
    }, 2000);
}

window.addEventListener("DOMContentLoaded", () => {
    updateEMI();
    initLoanTracker();

    // Auto-select loan type from URL (?type=VehicleLoan)
    const params = new URLSearchParams(window.location.search);
    const typeParam = params.get("type");
    const loanSelect = document.getElementById("loanType");
    if (typeParam && loanSelect) {
        loanSelect.value = typeParam;
    }
});
