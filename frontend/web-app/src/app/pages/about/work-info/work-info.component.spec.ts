import { ComponentFixture, TestBed } from '@angular/core/testing';

import { WorkInfoComponent } from './work-info.component';

declare function beforeEach(action: () => void | Promise<void>): void;
declare function describe(name: string, action: () => void): void;
declare function it(name: string, action: () => void | Promise<void>): void;
declare function expect(actual: unknown): { toBeTruthy(): void };

describe('WorkInfoComponent', () => {
  let component: WorkInfoComponent;
  let fixture: ComponentFixture<WorkInfoComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WorkInfoComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(WorkInfoComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
