// Toggle Show/Hide Password on Login & Register pages
function togglePassword(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;

    if (input.type === "password") {
        input.type = "text";
        btn.textContent = "Hide";
    } else {
        input.type = "password";
        btn.textContent = "Show";
    }
}

// Validate Applicant inputs before submitting Loan Application
function validateLoanForm() {
    let valid = true;
    const income = parseFloat(document.getElementById("income").value);
    const creditScore = parseInt(document.getElementById("creditScore").value);
    const amount = parseFloat(document.getElementById("loanAmount").value);

    document.getElementById("incomeError").textContent = "";
    document.getElementById("scoreError").textContent = "";
    document.getElementById("amountError").textContent = "";

    if (isNaN(income) || income <= 0) {
        document.getElementById("incomeError").textContent = "Enter a valid positive annual income.";
        valid = false;
    }
    if (isNaN(creditScore) || creditScore < 300 || creditScore > 900) {
        document.getElementById("scoreError").textContent = "Credit score must be between 300 and 900.";
        valid = false;
    }
    if (isNaN(amount) || amount < 10000) {
        document.getElementById("amountError").textContent = "Minimum loan amount is ₹10,000.";
        valid = false;
    }
    return valid;
}
