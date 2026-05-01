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
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ActivatedRoute, Router } from '@angular/router';
import { Auth } from '../../../core/services/auth';
import { LeaveApproval } from '../../../shared/interfaces/leave-approval.interface';
import { LeaveRequest as ILeaveRequest } from '../../../shared/interfaces/leave-request.interface';
import {
  ConfirmDialog,
  ConfirmDialogResult,
} from '../confirm-dialog/confirm-dialog';
import { LeaveRequestService } from '../leave-request';

@Component({
  selector: 'app-leave-detail',
  imports: [
    CommonModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatChipsModule,
    MatDividerModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './leave-detail.html',
  styleUrl: './leave-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LeaveDetail implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);
  private readonly leaveService = inject(LeaveRequestService);
  private readonly dialog = inject(MatDialog);

  readonly loading = signal(true);
  readonly request = signal<ILeaveRequest | null>(null);
  readonly approvals = signal<LeaveApproval[]>([]);
  readonly notFound = signal(false);

  readonly employeeName = computed(() => {
    const req = this.request();
    return req ? this.leaveService.getEmployeeName(req.employeeId) : '';
  });

  readonly leaveTypeName = computed(() => {
    const req = this.request();
    return req ? this.leaveService.getLeaveTypeName(req.leaveTypeId) : '';
  });

  readonly canCancel = computed(() => {
    const req = this.request();
    if (!req) return false;
    if (req.status !== 'pending' && req.status !== 'approved') return false;
    const user = this.auth.user();
    if (!user) return false;
    return user.employeeId === req.employeeId || this.auth.isHrAdmin();
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.notFound.set(true);
      this.loading.set(false);
      return;
    }

    const request = this.leaveService.getLeaveRequestById(id);
    if (!request) {
      this.notFound.set(true);
      this.loading.set(false);
      return;
    }

    // Access control: only submitter or HR
    const user = this.auth.user();
    if (!user || (user.employeeId !== request.employeeId && !this.auth.isHrAdmin())) {
      this.router.navigate(['/unauthorized']);
      return;
    }

    this.request.set(request);
    this.approvals.set(this.leaveService.getApprovalsForRequest(id));
    this.loading.set(false);
  }

  getApproverName(approverEmployeeId: string): string {
    return this.leaveService.getEmployeeName(approverEmployeeId);
  }

  cancelRequest(): void {
    const req = this.request();
    if (!req) return;

    const message =
      req.status === 'approved'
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
        this.leaveService.cancelLeaveRequest(req.id);
        // Reload the request to reflect new status
        const updated = this.leaveService.getLeaveRequestById(req.id);
        if (updated) {
          this.request.set(updated);
        }
      }
    });
  }

  goBack(): void {
    this.router.navigate(['/leave-requests/my-leaves']);
  }
}
