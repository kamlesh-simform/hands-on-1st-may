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
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Auth } from '../../../core/services/auth';
import { LeaveRequest as ILeaveRequest } from '../../../shared/interfaces/leave-request.interface';
import {
  ConfirmDialog,
  ConfirmDialogResult,
} from '../confirm-dialog/confirm-dialog';
import { LeaveRequestService } from '../leave-request';

@Component({
  selector: 'app-my-leaves',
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
  templateUrl: './my-leaves.html',
  styleUrl: './my-leaves.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyLeaves implements OnInit {
  private readonly auth = inject(Auth);
  private readonly leaveService = inject(LeaveRequestService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);

  readonly loading = signal(true);
  readonly allRequests = signal<ILeaveRequest[]>([]);
  readonly displayedColumns = ['leaveType', 'from', 'to', 'workingDays', 'status', 'actions'];

  // Filter state
  readonly selectedYear = signal<number>(new Date().getFullYear());
  readonly selectedStatus = signal<string>('all');
  readonly selectedLeaveType = signal<string>('all');

  readonly years = computed(() => {
    const currentYear = new Date().getFullYear();
    return [currentYear - 1, currentYear, currentYear + 1];
  });

  readonly statuses = ['all', 'pending', 'approved', 'rejected', 'cancelled'];

  readonly leaveTypes = computed(() => {
    return [{ id: 'all', name: 'All' as const }, ...this.leaveService.getActiveLeaveTypes()];
  });

  readonly filteredRequests = computed(() => {
    let requests = this.allRequests();
    const year = this.selectedYear();
    const status = this.selectedStatus();
    const leaveType = this.selectedLeaveType();

    requests = requests.filter((r) => new Date(r.fromDate).getFullYear() === year);

    if (status !== 'all') {
      requests = requests.filter((r) => r.status === status);
    }
    if (leaveType !== 'all') {
      requests = requests.filter((r) => r.leaveTypeId === leaveType);
    }

    // Sort by creation date descending
    return [...requests].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  });

  ngOnInit(): void {
    // Restore filters from query params
    this.route.queryParams.subscribe((params) => {
      if (params['year']) this.selectedYear.set(+params['year']);
      if (params['status']) this.selectedStatus.set(params['status']);
      if (params['leaveType']) this.selectedLeaveType.set(params['leaveType']);
    });

    this.loadRequests();
  }

  private loadRequests(): void {
    const employeeId = this.auth.user()?.employeeId;
    if (!employeeId) {
      this.loading.set(false);
      return;
    }
    this.allRequests.set(this.leaveService.getMyLeaveRequests(employeeId));
    this.loading.set(false);
  }

  getLeaveTypeName(leaveTypeId: string): string {
    return this.leaveService.getLeaveTypeName(leaveTypeId);
  }

  onFilterChange(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        year: this.selectedYear(),
        status: this.selectedStatus(),
        leaveType: this.selectedLeaveType(),
      },
      queryParamsHandling: 'merge',
    });
  }

  canCancel(request: ILeaveRequest): boolean {
    return request.status === 'pending' || request.status === 'approved';
  }

  cancelRequest(request: ILeaveRequest): void {
    const message =
      request.status === 'approved'
        ? 'This leave has already been approved. Are you sure you want to cancel it?'
        : 'Are you sure you want to cancel this pending leave request?';

    const dialogRef = this.dialog.open(ConfirmDialog, {
      width: '420px',
      data: {
        title: 'Cancel Leave Request',
        message,
        confirmLabel: 'Cancel Leave',
        confirmColor: 'warn',
      },
    });

    dialogRef.afterClosed().subscribe((result: ConfirmDialogResult | undefined) => {
      if (result?.confirmed) {
        this.leaveService.cancelLeaveRequest(request.id);
        this.loadRequests();
      }
    });
  }
}
