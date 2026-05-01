import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatInputModule } from '@angular/material/input';

export interface ConfirmDialogData {
  title: string;
  message: string;
  showComments?: boolean;
  requireComments?: boolean;
  confirmLabel?: string;
  confirmColor?: 'primary' | 'warn';
}

export interface ConfirmDialogResult {
  confirmed: boolean;
  comments: string;
}

@Component({
  selector: 'app-confirm-dialog',
  imports: [FormsModule, MatDialogModule, MatButtonModule, MatInputModule],
  templateUrl: './confirm-dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialog {
  readonly dialogRef = inject(MatDialogRef<ConfirmDialog>);
  readonly data: ConfirmDialogData = inject(MAT_DIALOG_DATA);

  comments = '';

  get isConfirmDisabled(): boolean {
    return !!this.data.requireComments && !this.comments.trim();
  }

  onCancel(): void {
    this.dialogRef.close({ confirmed: false, comments: '' });
  }

  onConfirm(): void {
    this.dialogRef.close({ confirmed: true, comments: this.comments.trim() });
  }
}
