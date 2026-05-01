import { inject, Injectable } from '@angular/core';
import { Auth } from '../../core/services/auth';
import { LeaveApproval } from '../../shared/interfaces/leave-approval.interface';
import { LeaveBalance } from '../../shared/interfaces/leave-balance.interface';
import {
  LeaveRequest as ILeaveRequest,
  LeaveRequestStatus,
} from '../../shared/interfaces/leave-request.interface';
import { LeaveType } from '../../shared/interfaces/leave-type.interface';
import { Department } from '../../shared/interfaces/department.interface';
import { Employee } from '../../shared/interfaces/employee.interface';
import { InMemoryData } from '../../store/in-memory-data';

@Injectable({
  providedIn: 'root',
})
export class LeaveRequestService {
  private readonly store = inject(InMemoryData);
  private readonly auth = inject(Auth);

  // ─── Lookups ──────────────────────────────────────────

  getActiveLeaveTypes(): LeaveType[] {
    return this.store.leaveTypes.filter((lt) => lt.isActive);
  }

  getBalanceForType(
    employeeId: string,
    leaveTypeId: string,
    year: number,
  ): LeaveBalance | null {
    return (
      this.store.leaveBalances.find(
        (b) =>
          b.employeeId === employeeId &&
          b.leaveTypeId === leaveTypeId &&
          b.year === year,
      ) ?? null
    );
  }

  getLeaveTypeName(leaveTypeId: string): string {
    return this.store.leaveTypes.find((lt) => lt.id === leaveTypeId)?.name ?? 'Unknown';
  }

  getEmployeeName(employeeId: string): string {
    const emp = this.store.employees.find((e) => e.id === employeeId);
    return emp ? `${emp.firstName} ${emp.lastName}` : 'Unknown';
  }

  getEmployeesForHR(): Employee[] {
    return this.store.employees.filter((e) => e.isActive);
  }

  getDepartments(): Department[] {
    return this.store.departments.filter((d) => d.isActive);
  }

  getEmployeeDepartmentId(employeeId: string): string | null {
    return this.store.employees.find((e) => e.id === employeeId)?.departmentId ?? null;
  }

  // ─── Working-day calculation ──────────────────────────

  calculateWorkingDays(from: string, to: string): number {
    if (!from || !to) return 0;
    const start = new Date(from);
    const end = new Date(to);
    if (end < start) return 0;

    const holidays = new Set(
      this.store.publicHolidays.map((h) => h.date),
    );

    let count = 0;
    const cursor = new Date(start);
    while (cursor <= end) {
      const day = cursor.getDay(); // 0=Sun, 6=Sat
      const iso = cursor.toISOString().split('T')[0];
      if (day !== 0 && day !== 6 && !holidays.has(iso)) {
        count++;
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return count;
  }

  // ─── CRUD ─────────────────────────────────────────────

  submitLeaveRequest(data: {
    employeeId: string;
    leaveTypeId: string;
    fromDate: string;
    toDate: string;
    reason: string;
  }): { success: boolean; error?: string; request?: ILeaveRequest } {
    const year = new Date(data.fromDate).getFullYear();
    const balance = this.getBalanceForType(data.employeeId, data.leaveTypeId, year);
    if (!balance) {
      return { success: false, error: 'No leave balance record found for this leave type.' };
    }

    const workingDays = this.calculateWorkingDays(data.fromDate, data.toDate);
    if (workingDays <= 0) {
      return { success: false, error: 'Selected date range has no working days.' };
    }

    const remaining = balance.totalAllocated + balance.carryForward - balance.used;
    if (workingDays > remaining) {
      return {
        success: false,
        error: `Insufficient balance. You have ${remaining} day(s) remaining but requested ${workingDays}.`,
      };
    }

    const now = this.store.now();
    const request: ILeaveRequest = {
      id: this.store.generateId(),
      employeeId: data.employeeId,
      leaveTypeId: data.leaveTypeId,
      fromDate: data.fromDate,
      toDate: data.toDate,
      workingDays,
      reason: data.reason,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    };
    this.store.addLeaveRequest(request);
    return { success: true, request };
  }

  getMyLeaveRequests(employeeId: string): ILeaveRequest[] {
    return this.store.leaveRequests.filter((r) => r.employeeId === employeeId);
  }

  getLeaveRequestById(id: string): ILeaveRequest | undefined {
    return this.store.leaveRequests.find((r) => r.id === id);
  }

  getPendingApprovalsForManager(managerEmployeeId: string): ILeaveRequest[] {
    const directReportIds = new Set(
      this.store.employees
        .filter((e) => e.managerId === managerEmployeeId && e.isActive)
        .map((e) => e.id),
    );
    return this.store.leaveRequests.filter(
      (r) => r.status === 'pending' && directReportIds.has(r.employeeId),
    );
  }

  getAllPendingApprovals(): ILeaveRequest[] {
    return this.store.leaveRequests.filter((r) => r.status === 'pending');
  }

  // ─── Actions ──────────────────────────────────────────

  cancelLeaveRequest(id: string): boolean {
    const request = this.getLeaveRequestById(id);
    if (!request) return false;
    if (request.status !== 'pending' && request.status !== 'approved') return false;

    const wasApproved = request.status === 'approved';
    const updated: ILeaveRequest = {
      ...request,
      status: 'cancelled' as LeaveRequestStatus,
      updatedAt: this.store.now(),
    };
    this.store.updateLeaveRequest(updated);

    // Restore balance if was approved
    if (wasApproved) {
      const year = new Date(request.fromDate).getFullYear();
      const balance = this.getBalanceForType(request.employeeId, request.leaveTypeId, year);
      if (balance) {
        this.store.updateLeaveBalance({
          ...balance,
          used: Math.max(0, balance.used - request.workingDays),
        });
      }
    }
    return true;
  }

  approveLeaveRequest(
    id: string,
    approverEmployeeId: string,
    comments: string,
  ): boolean {
    const request = this.getLeaveRequestById(id);
    if (request?.status !== 'pending') return false;

    const updated: ILeaveRequest = {
      ...request,
      status: 'approved' as LeaveRequestStatus,
      updatedAt: this.store.now(),
    };
    this.store.updateLeaveRequest(updated);

    // Increment used balance
    const year = new Date(request.fromDate).getFullYear();
    const balance = this.getBalanceForType(request.employeeId, request.leaveTypeId, year);
    if (balance) {
      this.store.updateLeaveBalance({
        ...balance,
        used: balance.used + request.workingDays,
      });
    }

    const approval: LeaveApproval = {
      id: this.store.generateId(),
      leaveRequestId: id,
      approverEmployeeId,
      action: 'approved',
      comments,
      actionDate: this.store.now(),
    };
    this.store.addLeaveApproval(approval);
    return true;
  }

  rejectLeaveRequest(
    id: string,
    approverEmployeeId: string,
    comments: string,
  ): boolean {
    const request = this.getLeaveRequestById(id);
    if (request?.status !== 'pending') return false;

    const updated: ILeaveRequest = {
      ...request,
      status: 'rejected' as LeaveRequestStatus,
      updatedAt: this.store.now(),
    };
    this.store.updateLeaveRequest(updated);

    const approval: LeaveApproval = {
      id: this.store.generateId(),
      leaveRequestId: id,
      approverEmployeeId,
      action: 'rejected',
      comments,
      actionDate: this.store.now(),
    };
    this.store.addLeaveApproval(approval);
    return true;
  }

  getApprovalsForRequest(leaveRequestId: string): LeaveApproval[] {
    return this.store.leaveApprovals.filter(
      (a) => a.leaveRequestId === leaveRequestId,
    );
  }
}
