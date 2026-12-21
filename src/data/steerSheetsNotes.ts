import type { ClientNotes } from './clientSheets';

// STEER LLC — FTG's working notes.
//
// Kept apart from the statements deliberately. These are drafts about the
// client's own bookkeeping, and this module is imported only when a staff
// member is viewing, so none of it reaches the client at all.

export const STEER_NOTES: ClientNotes = {
  'TL;DR': [
    [null, "STEER LLC", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    [null, "Monthly / YTD Financial TL;DR  ·  prepared by Finance Therapy Group (FTG)", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "Industry", "Sustain focus (growing)", "Rebuild focus (declining)", "Staffing driver"],
    [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "Jan 2026", null, "Behavioral / Mental Health", "keeping the clinician schedule full, driving client rebooking and retention, and optimizing the payer mix", "client rebooking and retention, filling open session slots, and clinician utilization", "clinician schedules to session volume"],
    [null, "Period From:", "Jan 2026", "Period To:", "Nov 2026", null, null, null, null, null, null, null, null, null, null, "Feb 2026", null, "Childcare / Early Education", "enrollment and attendance, filling open classroom slots, and add-on program revenue", "enrollment, waitlist conversion, and classroom utilization / staff-to-child ratios", "staffing to enrollment and required staff-to-child ratios"],
    [null, "Industry:", "Education / Tutoring", null, null, null, null, null, null, null, null, null, null, null, null, "Mar 2026", null, "Healthcare / Medical Clinic", "patient visit volume, payer mix, and procedures per visit", "appointment fill rate, no-shows, and reimbursement/coding capture", "clinical staffing to patient visit volume"],
    [null, "TL;DR - KEY HIGHLIGHTS  (Jan-Nov 2026)", null, null, null, null, null, null, null, null, null, null, null, null, null, "Apr 2026", null, "Wellness / Therapy / Spa", "keeping the calendar full, rebooking and memberships, and higher-value add-ons", "client rebooking, filling open slots, and the treatment/service mix", "practitioner hours to booking volume"],
    [null, "Metric", "This Period", null, "% of Revenue / Note", null, null, null, null, null, null, null, null, null, null, "May 2026", null, "Education / Tutoring", "student enrollment, session attendance, and program mix", "enrollment, attendance, and instructor utilization", "instructor hours to enrolled sessions"],
    [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "Jun 2026", null, "Professional Services", "billable utilization, new engagements, and rate realization", "the sales pipeline, billing cadence, and utilization", "team capacity to billable demand"],
    [null, "Revenue", 1209316.32, null, "-", null, null, null, null, null, null, null, null, null, null, "Jul 2026", null, "Other", "protecting revenue, controlling costs, and improving margin", "the top revenue drivers and largest cost lines", "staffing to activity volume"],
    [null, "Gross Profit", 1209316.32, null, 1, null, null, null, null, null, null, null, null, null, null, "Aug 2026", null, null, null, null, null],
    [null, "Operating Expense", 989553.81, null, 0.818275, null, null, null, null, null, null, null, null, null, null, "Sep 2026", null, null, null, null, null],
    [null, "Net Income (Loss)", 219762.51, null, 0.181725, null, null, null, null, null, null, null, null, null, null, "Oct 2026", null, null, null, null, null],
    [null, "Ending Cash", 94453.56, null, "-", null, null, null, null, null, null, null, null, null, null, "Nov 2026", null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "Dec 2026", null, null, null, null, null],
    [null, "KEY RATIOS", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    [null, "Ratio", "This Period", null, "Rationale", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    [null, "Net Margin (%)", 0.181725, null, "Profit kept per $1 of revenue; strong.", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    [null, "Cash to Expense Ratio", 1.049957, null, "Months of operating expense covered by cash on hand; tight buffer.", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    [null, "Employee Expense Ratio", 0.389358, null, "Payroll-related cost as a share of sales; lean.", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "HELPER BLOCK - do not edit", null, null, null, null, null],
    [null, "KEY DRIVERS", null, null, null, null, null, null, null, null, null, null, null, null, null, "Start col index", 13, null, null, null, null],
    [null, "Revenue", "Revenue totaled $1,209,316 for the period.", null, null, null, null, null, null, null, null, null, null, null, null, "End col index", 23, null, null, null, null],
    [null, "Labor", "Payroll was 38.9% of revenue; contract labor $21,804.", null, null, null, null, null, null, null, null, null, null, null, null, "Months in period", 11, null, null, null, null],
    [null, "Cost base", "Total operating expense $989,554 (81.8% of revenue).", null, null, null, null, null, null, null, null, null, null, null, null, "Prior start index", 2, null, null, null, null],
    [null, "Fixed costs", "Rent & utilities ≈ $135,152 over the period, largely fixed regardless of volume.", null, null, null, null, null, null, null, null, null, null, null, null, "Prior end index", 12, null, null, null, null],
    [null, "Discretionary", "Charitable contributions ≈ $125,144 (10.3% of revenue) - abnormally high for a service business and the largest discretionary line after payroll.", null, null, null, null, null, null, null, null, null, null, null, null, "Prior period exists (2026 only - 2025 has no comparable data)", 0, null, null, null, null],
    [null, "SUMMARY", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    [null, "For Jan-Nov 2026, revenue was $1,209,316 and net income was $219,763 (18.2% margin). The period was profitable. Cash covers 1.0x of monthly OpEx and payroll is 38.9% of sales. Sustain momentum by student enrollment, session attendance, and program mix. Payroll is the dominant cost lever; align instructor hours to enrolled sessions to protect margin.", null, null, null, null, null, null, null, null, null, null, null, null, null, "Line item", "Current", "Prior", null, null, null],
    [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "Revenue (STEER PL r9)", 1209316.32, 0, null, null, null],
    [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "Gross Profit (r10)", 1209316.32, 0, null, null, null],
    [null, "Basis note: Dec 2025 is a catch-up period (all pre-Dec-2025 activity booked in one month) and 2025 carries no comparable monthly data, so prior-period comparisons are suppressed. Monthly revenue swings 9.6x between the highest and lowest month of Jan-Nov 2026, so single-month reads are unreliable - use the trailing 3-month average on the Dashboard.", null, null, null, null, null, null, null, null, null, null, null, null, null, "Total Expenses (r43)", 989553.81, 0, null, null, null],
    [null, "RECOMMENDATIONS & ACTION PLAN", null, null, null, null, null, null, null, null, null, null, null, null, null, "Net Income (r45)", 219762.51, 0, null, null, null],
    [null, "Area", "Finding", "Recommended Action", "Next-Period Target", "Forecast Impact", null, null, null, null, null, null, null, null, null, "Ending Cash (STEER BS r10)", 94453.56, 0, null, null, null],
    [null, "Revenue", "Revenue totaled $1,209,316 for the period.", "Sustain: student enrollment, session attendance, and program mix.", "Dec 2026 onward: sustain the monthly run-rate", "Each 5% revenue lift ≈ $60,466 of additional gross profit.", null, null, null, null, null, null, null, null, null, "Payroll block + contractor", 470856.65, 0, null, null, null],
    [null, "Profitability / Net Margin", "Net margin 18.2%; profitable.", "Protect margin; reinvest selectively.", "Dec 2026 onward: net margin > 0%", "Sustaining margin builds cash reserve.", null, null, null, null, null, null, null, null, null, "Contractor expenses (r20)", 21804.05, null, null, null, null],
    [null, "Operating Costs", "OpEx $989,554 (81.8% of revenue); payroll is the largest line.", "Hold OpEx growth below revenue growth.", "Dec 2026 onward: OpEx < revenue", "Payroll is the biggest line; align instructor hours to enrolled sessions.", null, null, null, null, null, null, null, null, null, "Rent + Utilities (r35+r40)", 135152.1, null, null, null, null],
    [null, "Liquidity (Cash / Expense)", "Cash covers 1.0x of monthly operating expense.", "Build cash reserve: time large outflows and tighten collections.", "Dec 2026 onward: keep > 1.5x monthly OpEx", "At the current run-rate, cash covers about 1.0 months of OpEx.", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    [null, "Employee Cost Ratio", "Payroll-related cost is 38.9% of sales.", "Labor cost is within a healthy range; hold staffing to demand.", "Dec 2026 onward: hold payroll near 38.9% of sales", "Each 1 pp reduction ≈ $12,093 saved per period.", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    [null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
    [null, "Live-linked to the STEER PL and STEER BS tabs. Set Period From / Period To above to change the reporting window. Dec 2025 is a catch-up period and 2025 carries no comparable monthly data, so prior-period comparisons are suppressed.", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
  ],
};

export default STEER_NOTES;
