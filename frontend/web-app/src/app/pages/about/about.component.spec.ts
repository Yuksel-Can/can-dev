import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AboutComponent } from './about.component';

declare function beforeEach(action: () => void | Promise<void>): void;
declare function describe(name: string, action: () => void): void;
declare function it(name: string, action: () => void | Promise<void>): void;
declare function expect(actual: unknown): { toBeTruthy(): void };

describe('AboutComponent', () => {
  let component: AboutComponent;
  let fixture: ComponentFixture<AboutComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AboutComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AboutComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
