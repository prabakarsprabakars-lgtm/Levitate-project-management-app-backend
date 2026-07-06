const nodemailer = require('nodemailer');

/**
 * Send welcome email with credentials
 */
const sendWelcomeEmail = async (email, password) => {
  // Create transporter inside the function to ensure latest env variables are used
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: process.env.SMTP_PORT || 587,
    secure: false, 
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  const mailOptions = {
    from: `"ProManage Admin" <${process.env.SMTP_USER}>`,
    to: email,
    subject: 'Welcome to ProManage - Your Account Credentials',
    text: `Hello,\n\nAn account has been created for you on ProManage.\n\nYour login credentials are:\nEmail: ${email}\nPassword: ${password}\n\nPlease log in and change your password immediately.\n\nBest regards,\nProManage Team`,
    html: `
      <h2>Welcome to ProManage</h2>
      <p>An account has been created for you on ProManage.</p>
      <p><strong>Your login credentials are:</strong></p>
      <ul>
        <li><strong>Email:</strong> ${email}</li>
        <li><strong>Password:</strong> ${password}</li>
      </ul>
      <p>Please log in and change your password immediately.</p>
      <div style="margin: 30px 0;">
        <a href="${process.env.FRONTEND_URL || 'http://localhost:5173'}" 
           style="background-color: #4F46E5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
          Login
        </a>
      </div>
      <br>
      <p>Best regards,<br>ProManage Team</p>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
    console.log('Welcome email sent successfully to:', email);
    return { success: true };
  } catch (error) {
    console.error('Error sending welcome email:', error.message);
    return { success: false, error: error.message };
  }
};

module.exports = { sendWelcomeEmail };
