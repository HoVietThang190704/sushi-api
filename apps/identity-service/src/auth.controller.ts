import {
  Controller,
  Post,
  Get,
  Patch,
  Delete,
  Param,
  ParseUUIDPipe,
  Body,
  Req,
  Res,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import {
  CreateCustomerAddressDto,
  UpdateCustomerAddressDto,
  UpdateProfileDto,
} from './dto/customer-profile.dto';
import { ChangePasswordDto } from './staff/dto/staff.dto';
import { JwtAuthGuard, CurrentUser } from '@common';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.register(dto);
    this.setTokenCookies(
      response,
      result.tokens.accessToken,
      result.tokens.refreshToken,
    );
    return result;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(dto);
    this.setTokenCookies(
      response,
      result.tokens.accessToken,
      result.tokens.refreshToken,
    );
    return result;
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async getMe(@CurrentUser('sub') userId: string) {
    return this.authService.getPublicProfile(userId);
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  async updateProfile(
    @CurrentUser('sub') userId: string,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.authService.updateProfile(userId, dto);
  }

  @Get('addresses')
  @UseGuards(JwtAuthGuard)
  async listAddresses(@CurrentUser('sub') userId: string) {
    return this.authService.listAddresses(userId);
  }

  @Post('addresses')
  @UseGuards(JwtAuthGuard)
  async createAddress(
    @CurrentUser('sub') userId: string,
    @Body() dto: CreateCustomerAddressDto,
  ) {
    return this.authService.createAddress(userId, dto);
  }

  @Patch('addresses/:id')
  @UseGuards(JwtAuthGuard)
  async updateAddress(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerAddressDto,
  ) {
    return this.authService.updateAddress(userId, id, dto);
  }

  @Delete('addresses/:id')
  @UseGuards(JwtAuthGuard)
  async deleteAddress(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.authService.deleteAddress(userId, id);
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser('sub') userId: string,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.changePassword(
      userId,
      dto.currentPassword,
      dto.newPassword,
    );
    this.setTokenCookies(
      response,
      result.tokens.accessToken,
      result.tokens.refreshToken,
    );
    return result;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() request: Request,
    @Body('refreshToken') bodyToken: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const bearerToken = request.headers.authorization?.replace('Bearer ', '');
    const cookies = request.cookies as Record<string, string> | undefined;
    const refreshToken =
      cookies?.['refresh_token'] || bodyToken || bearerToken || '';

    const result = await this.authService.refreshToken(refreshToken);

    this.setTokenCookies(
      response,
      result.tokens.accessToken,
      result.tokens.refreshToken,
    );

    return result;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const cookies = request.cookies as Record<string, string> | undefined;
    const refreshToken = cookies?.['refresh_token'];
    await this.authService.revokeToken(refreshToken);

    response.clearCookie('access_token');
    response.clearCookie('refresh_token');
    return { message: 'Logged out successfully' };
  }

  @Delete('account')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async deleteOwnAccount(
    @CurrentUser('sub') userId: string,
    @Body('password') password: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.deleteCustomerAccount(
      userId,
      password,
    );
    response.clearCookie('access_token');
    response.clearCookie('refresh_token');
    return result;
  }

  private isCookieSecure(): boolean {
    if (process.env.COOKIE_SECURE !== undefined) {
      return process.env.COOKIE_SECURE === 'true';
    }
    return process.env.NODE_ENV === 'production';
  }

  private setTokenCookies(
    response: Response,
    accessToken: string,
    refreshToken: string,
  ) {
    const secure = this.isCookieSecure();
    response.cookie('access_token', accessToken, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      maxAge: 15 * 60 * 1000, // 15 phút
    });

    response.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 ngày
    });
  }
}
