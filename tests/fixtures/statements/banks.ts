/**
 * Synthetic statements shaped like common Indian bank downloads. Every name,
 * number and amount is made up; only the layouts follow the banks' formats.
 */

/** HDFC "delimited" download: preamble, asterisk rows, dd/mm/yy, wrapped narration, summary footer. */
export const HDFC_CSV = [
  "HDFC BANK Ltd.,,,,,,",
  "Statement of accounts,,,,,,",
  "MR TEST PERSON,,,,,,",
  '"Account No :00000000000000",,,,,,',
  "IFSC : HDFC0000000,,,,,,",
  ",,,,,,",
  "  Date   ,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance",
  "********,********,********,********,********,********,********",
  '01/04/26,SALARY ACME PVT LTD APR 2026,0000123456,01/04/26,,"50,000.00","60,000.00"',
  '03/04/26,UPI-NETFLIX-NETFLIX@HDFC-1234,UPI000111,03/04/26,649.00,,"59,351.00"',
  '05/04/26,NEFT DR-HDFC0000001-TEST LANDLORD-,N000222,05/04/26,"15,000.00",,"44,351.00"',
  ",RENT APRIL FLAT 4B,,,,,",
  '10/04/26,ATW-0000-CASH WITHDRAWAL,,10/04/26,"2,000.00",,"42,351.00"',
  "********,********,********,********,********,********,********",
  "STATEMENT SUMMARY  :-,,,,,,",
  "Opening Balance,Dr Count,Cr Count,Debits,Credits,Closing Bal,",
  '"10,000.00",3,1,"17,649.00","50,000.00","42,351.00",',
  "Generated On: 11/12/2026,,,,,,",
].join("\r\n");

/** SBI: key/value preamble, D MMM YYYY dates, space-padded amounts, computer-generated footer. */
export const SBI_CSV = [
  "Account Name\t:\tMr. TEST PERSON",
  "Address\t:\t1 TEST STREET CHENNAI",
  "Account Number\t:\t_00000000000",
  "Balance as on 1 Apr 2026\t:\t10,000.00",
  "",
  "Txn Date\tValue Date\tDescription\tRef No./Cheque No.\t        Debit\tCredit\tBalance",
  "2 Apr 2026\t2 Apr 2026\tBY TRANSFER-NEFT*ACME PVT LTD\tTRANSFER FROM 0000\t\t50,000.00\t60,000.00",
  "4 Apr 2026\t4 Apr 2026\tTO TRANSFER-UPI/DR/000111/SPOTIFY\tTRANSFER TO 0000\t 119.00\t\t59,881.00",
  "6 Apr 2026\t6 Apr 2026\tDEBIT-ATMCard AMC 0000\t\t 236.00\t\t59,645.00",
  "",
  "**This is a computer generated statement and does not require a signature",
].join("\n");

/** ICICI: serial column, both value and transaction dates, "(INR )" headers, legend footer. */
export const ICICI_CSV = [
  "DETAILED STATEMENT,,,,,,,,",
  "Transaction Date from 01/04/2026 to 30/04/2026,,,,,,,,",
  ",S No.,Value Date,Transaction Date,Cheque Number,Transaction Remarks,Withdrawal Amount (INR ),Deposit Amount (INR ),Balance (INR )",
  ',1,01/04/2026,01/04/2026,-,BIL/INFT/000111/ELECTRICITY BOARD,"1,250.00",0.00,"8,750.00"',
  ',2,02/04/2026,02/04/2026,-,MMT/IMPS/000222/SALARY/ACME,0.00,"45,000.00","53,750.00"',
  ',3,15/04/2026,15/04/2026,-,UPI/000333/AMAZON PRIME/PAYMENT,299.00,0.00,"53,451.00"',
  ",,,,,,,,",
  "Legends Used in Account Statement,,,,,,,,",
  "INF - Internet Fund Transfer,,,,,,,,",
].join("\n");

/** Axis: short headers (DR/CR/BAL), dd-mm-yyyy, a dated OPENING BALANCE row. */
export const AXIS_CSV = [
  "Name :- TEST PERSON,,,,,,",
  "Statement of Account No - 000000000000 for the period (From : 01-04-2026 To : 30-04-2026),,,,,,",
  "Tran Date,CHQNO,PARTICULARS,DR,CR,BAL,SOL",
  "01-04-2026,,OPENING BALANCE,,,5000.00,",
  "02-04-2026,,UPI/P2A/000111/MOTHER/Family,3000.00,,2000.00,1234",
  "03-04-2026,,NEFT/ACME PVT LTD/SALARY,,40000.00,42000.00,1234",
  "07-04-2026,,ECS/LIC OF INDIA/PREMIUM,2500.00,,39500.00,1234",
  "TRANSACTION TOTAL,,,5500.00,40000.00,,",
  "CLOSING BALANCE,,,,,39500.00,",
].join("\n");

/** Kotak: one Amount column with a separate Dr / Cr flag, "(Cr)" balances. */
export const KOTAK_CSV = [
  "Kotak Mahindra Bank,,,,,,",
  "Account Statement,,,,,,",
  "CRN,XXXX0000,,,,,",
  "Sl. No.,Date,Description,Chq / Ref number,Amount,Dr / Cr,Balance",
  '1,01-04-2026,IMPS-000111-ACME PVT LTD-SALARY,IMPS-000111,"55,000.00",CR,"65,000.00(Cr)"',
  '2,02-04-2026,UPI/NETFLIX/000222,UPI-000222,649.00,DR,"64,351.00(Cr)"',
  '3,05-04-2026,NACH/HDFC LTD/HOME LOAN EMI,NACH-000333,"21,500.00",DR,"42,851.00(Cr)"',
].join("\n");

/** Newest first, one signed Amount column. */
export const NEWEST_FIRST_SIGNED_CSV = [
  "Date,Description,Amount,Balance",
  '20/04/2026,SWIGGY ORDER,-450.00,"9,100.00"',
  '18/04/2026,REFUND FLIPKART,550.00,"9,550.00"',
  '15/04/2026,ELECTRICITY,"-1,000.00","9,000.00"',
  '01/04/2026,OPENING CREDIT,"10,000.00","10,000.00"',
].join("\n");
