<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password;

final class ProfileController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        return response()->json([
            'profile' => $this->serialize($user),
        ]);
    }

    public function update(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:120'],
            'job_title' => ['nullable', 'string', 'max:120'],
        ]);

        $user->forceFill([
            'name' => trim($validated['name']),
            'job_title' => isset($validated['job_title']) && trim($validated['job_title']) !== ''
                ? trim($validated['job_title'])
                : null,
        ])->save();

        return response()->json([
            'profile' => $this->serialize($user->refresh()),
        ]);
    }

    public function uploadAvatar(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $request->validate([
            'avatar' => ['required', 'image', 'mimes:png,jpg,jpeg,webp', 'max:2048'],
        ]);

        $file = $request->file('avatar');

        if (! $file instanceof UploadedFile) {
            return response()->json(['message' => 'A valid image file is required.'], 422);
        }

        $extension = strtolower($file->getClientOriginalExtension() ?: 'png');
        $path = "avatars/user_{$user->id}/".Str::uuid()->toString().".{$extension}";

        Storage::disk('public')->put($path, $file->get());

        if ($user->avatar_path !== null && Storage::disk('public')->exists($user->avatar_path)) {
            Storage::disk('public')->delete($user->avatar_path);
        }

        $user->forceFill(['avatar_path' => $path])->save();

        return response()->json([
            'profile' => $this->serialize($user->refresh()),
        ]);
    }

    public function deleteAvatar(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        if ($user->avatar_path !== null) {
            if (Storage::disk('public')->exists($user->avatar_path)) {
                Storage::disk('public')->delete($user->avatar_path);
            }

            $user->forceFill(['avatar_path' => null])->save();
        }

        return response()->json([
            'profile' => $this->serialize($user->refresh()),
        ]);
    }

    public function updatePassword(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $validated = $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'confirmed', Password::min(8)],
        ]);

        if (! Hash::check($validated['current_password'], $user->password)) {
            return response()->json([
                'message' => 'Your current password is incorrect.',
            ], 422);
        }

        $user->forceFill([
            'password' => Hash::make($validated['password']),
        ])->save();

        return response()->json([
            'message' => 'Password updated successfully.',
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serialize(User $user): array
    {
        return [
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'job_title' => $user->job_title,
            'avatar_url' => $user->avatar_path !== null
                ? asset('storage/'.ltrim($user->avatar_path, '/'))
                : null,
            'email_verified_at' => $user->email_verified_at !== null
                ? Carbon::parse($user->email_verified_at)->toIso8601String()
                : null,
            'terms_accepted_at' => $user->terms_accepted_at !== null
                ? Carbon::parse($user->terms_accepted_at)->toIso8601String()
                : null,
            'last_login_at' => $user->last_login_at !== null
                ? Carbon::parse($user->last_login_at)->toIso8601String()
                : null,
            'is_super_admin' => $user->is_super_admin,
        ];
    }
}
