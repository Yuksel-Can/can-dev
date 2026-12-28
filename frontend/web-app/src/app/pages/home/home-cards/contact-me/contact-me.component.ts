import { Component } from '@angular/core';
import { ClipboardModule } from '@angular/cdk/clipboard';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { environment } from '../../../../../environments/environment';
import { ConfettiService } from '../../../../core/services/confetti.service';

@Component({
    selector: 'app-contact-me',
  standalone: true,
    imports: [ClipboardModule, CommonModule, FormsModule],
    templateUrl: './contact-me.component.html',
    styleUrl: './contact-me.component.css'
})
export class ContactMeComponent {
  constructor(public confettiService: ConfettiService) { }
  value = "yukselcanozdemir@gmail.com";
  
  showContactForm = false;
  isSubmitting = false;
  formData = {
    name: '',
    email: '',
    message: ''
  };

  openContactForm() {
    this.showContactForm = true;
  }

  closeContactForm() {
    this.showContactForm = false;
    this.resetForm();
  }

  resetForm() {
    this.formData = { name: '', email: '', message: '' };
  }

  async submitForm() {
    if (!this.formData.name || !this.formData.email || !this.formData.message) {
      alert('Lütfen tüm alanları doldurunuz.');
      return;
    }

    this.isSubmitting = true;
    try {
      const response = await fetch(environment.contactApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(this.formData),
      });

      if (response.ok) {
        this.confettiService.celebrate();
         this.confettiService.fireworks();
         alert('Mesaj başarıyla gönderildi! 🎉');
        this.closeContactForm();
      } else {
        alert('Mesaj gönderilemedi. Lütfen tekrar deneyin.');
      }
    } catch (error) {
      console.error('Mesaj gönderme hatası:', error);
      alert('Mesaj gönderilirken bir hata oluştu. Lütfen tekrar deneyin.');
    } finally {
      this.isSubmitting = false;
    }
  }

}
