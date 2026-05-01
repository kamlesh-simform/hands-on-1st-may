import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnInit,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../../../core/services/auth';
import { LeaveBalance } from '../../../shared/interfaces/leave-balance.interface';
import { LeaveType } from '../../../shared/interfaces/leave-type.interface';
import { Employee } from '../../../shared/interfaces/employee.interface';
import { LeaveRequestService } from '../leave-request';

@Component({
  selector: 'app-apply-leave',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    MatCardModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatIconModule,
    MatProgressSpinnerModule,
  ],
  templateUrl: './apply-leave.html',
  styleUrl: './apply-leave.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApplyLeave implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  readonly auth = inject(Auth);
  private readonly leaveService = inject(LeaveRequestService);

  readonly leaveTypes = signal<LeaveType[]>([]);
  readonly employees = signal<Employee[]>([]);
  readonly selectedBalance = signal<LeaveBalance | null>(null);
  readonly balanceError = signal<string | null>(null);
  readonly workingDays = signal<number>(0);
  readonly submitError = signal<string | null>(null);
  readonly submitting = signal(false);

  readonly remaining = computed(() => {
    const b = this.selectedBalance();
    if (!b) return null;
    return b.totalAllocated + b.carryForward - b.used;
  });

  readonly form = this.fb.group({
    employeeId: [''],
    leaveTypeId: ['', Validators.required],
    fromDate: [null as Date | null, Validators.required],
    toDate: [null as Date | null, Validators.required],
    reason: ['', Validators.required],
  });

  ngOnInit(): void {
    this.leaveTypes.set(this.leaveService.getActiveLeaveTypes());

    if (this.auth.isHrAdmin()) {
      this.employees.set(this.leaveService.getEmployeesForHR());
    }
  }

  private getTargetEmployeeId(): string {
    if (this.auth.isHrAdmin() && this.form.value.employeeId) {
      return this.form.value.employeeId;
    }
    return this.auth.user()?.employeeId ?? '';
  }

  onLeaveTypeChange(): void {
    this.updateBalance();
  }

  onEmployeeChange(): void {
    this.updateBalance();
  }

  onDateChange(): void {
    this.updateWorkingDays();
  }

  private updateBalance(): void {
    const leaveTypeId = this.form.value.leaveTypeId;
    const employeeId = this.getTargetEmployeeId();
    if (!leaveTypeId || !employeeId) {
      this.selectedBalance.set(null);
      this.balanceError.set(null);
      return;
    }

    const year = new Date().getFullYear();
    const balance = this.leaveService.getBalanceForType(employeeId, leaveTypeId, year);
    if (balance) {
      this.selectedBalance.set(balance);
      this.balanceError.set(null);
    } else {
      this.selectedBalance.set(null);
      this.balanceError.set('No leave balance record found for this leave type.');
    }
  }

  private updateWorkingDays(): void {
    const from = this.form.value.fromDate;
    const to = this.form.value.toDate;
    if (!from || !to) {
      this.workingDays.set(0);
      return;
    }
    const fromStr = this.toDateString(from);
    const toStr = this.toDateString(to);
    this.workingDays.set(this.leaveService.calculateWorkingDays(fromStr, toStr));
  }

  private toDateString(d: Date): string {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  get isSubmitDisabled(): boolean {
    return (
      this.form.invalid ||
      this.workingDays() === 0 ||
      !!this.balanceError() ||
      this.submitting()
    );
  }

  onSubmit(): void {
    if (this.isSubmitDisabled) return;

    this.submitting.set(true);
    this.submitError.set(null);

    const v = this.form.getRawValue();
    const result = this.leaveService.submitLeaveRequest({
      employeeId: this.getTargetEmployeeId(),
      leaveTypeId: v.leaveTypeId!,
      fromDate: this.toDateString(v.fromDate!),
      toDate: this.toDateString(v.toDate!),
      reason: v.reason!,
    });

    this.submitting.set(false);

    if (!result.success) {
      this.submitError.set(result.error ?? 'Failed to submit leave request.');
      return;
    }

    this.router.navigate(['/leave-requests/my-leaves']);
  }
}
