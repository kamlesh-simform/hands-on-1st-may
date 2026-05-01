import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { Auth } from '../../../core/services/auth';
import { LeaveRequest as ILeaveRequest } from '../../../shared/interfaces/leave-request.interface';
import { Employee } from '../../../shared/interfaces/employee.interface';
import { Department } from '../../../shared/interfaces/department.interface';
import {
  ConfirmDialog,
  ConfirmDialogResult,
} from '../confirm-dialog/confirm-dialog';
import { LeaveRequestService } from '../leave-request';

@Component({
  selector: 'app-approval-queue',
  imports: [
    CommonModule,
    RouterLink,
    MatTableModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    MatSelectModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './approval-queue.html',
  styleUrl: './approval-queue.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalQueue implements OnInit {
  readonly auth = inject(Auth);
  private readonly leaveService = inject(LeaveRequestService);
  private readonly dialog = inject(MatDialog);

  readonly loading = signal(true);
  readonly allRequests = signal<ILeaveRequest[]>([]);
  readonly displayedColumns = [
    'employee',
    'leaveType',
    'from',
    'to',
    'workingDays',
    'reason',
    'actions',
  ];

  // HR-only filter state
  readonly employees = signal<Employee[]>([]);
  readonly departments = signal<Department[]>([]);
  readonly selectedEmployeeId = signal<string>('all');
  readonly selectedDepartmentId = signal<string>('all');

  readonly filteredRequests = computed(() => {
    let requests = this.allRequests();
    const empFilter = this.selectedEmployeeId();
    const deptFilter = this.selectedDepartmentId();

    if (empFilter !== 'all') {
      requests = requests.filter((r) => r.employeeId === empFilter);
    }
    if (deptFilter !== 'all') {
      requests = requests.filter((r) => {
        const deptId = this.leaveService.getEmployeeDepartmentId(r.employeeId);
        return deptId === deptFilter;
      });
    }

    return [...requests].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  });

  ngOnInit(): void {
    if (this.auth.isHrAdmin()) {
      this.employees.set(this.leaveService.getEmployeesForHR());
      this.departments.set(this.leaveService.getDepartments());
    }
    this.loadRequests();
  }

  private loadRequests(): void {
    const user = this.auth.user();
    if (!user) {
      this.loading.set(false);
      return;
    }

    if (this.auth.isHrAdmin()) {
      this.allRequests.set(this.leaveService.getAllPendingApprovals());
    } else {
      this.allRequests.set(
        this.leaveService.getPendingApprovalsForManager(user.employeeId),
      );
    }
    this.loading.set(false);
  }

  getEmployeeName(employeeId: string): string {
    return this.leaveService.getEmployeeName(employeeId);
  }

  getLeaveTypeName(leaveTypeId: string): string {
    return this.leaveService.getLeaveTypeName(leaveTypeId);
  }

  approve(request: ILeaveRequest): void {
    const dialogRef = this.dialog.open(ConfirmDialog, {
      width: '420px',
      data: {
        title: 'Approve Leave Request',
        message: `Approve ${this.getEmployeeName(request.employeeId)}'s leave request for ${request.workingDays} day(s)?`,
        showComments: true,
        requireComments: false,
        confirmLabel: 'Approve',
        confirmColor: 'primary',
      },
    });

    dialogRef.afterClosed().subscribe((result: ConfirmDialogResult | undefined) => {
      if (result?.confirmed) {
        const user = this.auth.user();
        if (user) {
          this.leaveService.approveLeaveRequest(request.id, user.employeeId, result.comments);
          this.loadRequests();
        }
      }
    });
  }

  reject(request: ILeaveRequest): void {
    const dialogRef = this.dialog.open(ConfirmDialog, {
      width: '420px',
      data: {
        title: 'Reject Leave Request',
        message: `Reject ${this.getEmployeeName(request.employeeId)}'s leave request for ${request.workingDays} day(s)?`,
        showComments: true,
        requireComments: true,
        confirmLabel: 'Reject',
        confirmColor: 'warn',
      },
    });

    dialogRef.afterClosed().subscribe((result: ConfirmDialogResult | undefined) => {
      if (result?.confirmed) {
        const user = this.auth.user();
        if (user) {
          this.leaveService.rejectLeaveRequest(request.id, user.employeeId, result.comments);
          this.loadRequests();
        }
      }
    });
  }
}
